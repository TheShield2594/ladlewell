/** schema.org/Recipe (JSON-LD) — used by URL import, Nextcloud Cookbook, and generic JSON. */
import { cleanExtras } from '$lib/extras';
import { parse as parseHtml } from 'node-html-parser';
import { cleanText, findTimer, parseDuration, parseIngredient, parseServings } from '$lib/parse';
import type { Nutrition, RecipeDraft, Step } from '$lib/types';
import type { ImportBundle, ImportItem } from './types';
import { outermost } from './shared';
import { json, type Files } from './zip';
import { download } from '../outbound';

type O = Record<string, any>;

/** Whether a node has a type, written "Recipe" or "http://schema.org/Recipe". */
const isTypeOf = (o: O, ...types: string[]) =>
	(Array.isArray(o['@type']) ? o['@type'] : [o['@type']]).some((t) => types.includes(String(t).replace(/^https?:\/\/schema\.org\//i, '').toLowerCase()));

/**
 * JSON-LD as sites write it: wrapped in HTML comments, or with real line breaks and tabs inside its strings,
 * which JSON doesn't allow. Throws when it still isn't JSON.
 */
export function parseJsonLd(raw: string): unknown {
	const src = raw.trim().replace(/^\s*<!--|-->\s*$/g, '');
	try {
		return JSON.parse(src);
	} catch (e) {
		const fixed = escapeControls(src);
		if (fixed === src) throw e;
		return JSON.parse(fixed);
	}
}

/** JSON with the control characters inside its strings escaped. */
function escapeControls(src: string): string {
	let out = '';
	let from = 0;
	let inString = false;
	for (let i = 0; i < src.length; i++) {
		const c = src[i];
		if (c === '"') inString = !inString;
		else if (!inString) continue;
		else if (c < ' ' || (c === '\\' && src[i + 1] < ' ')) {
			// A backslash before a real line break goes with it.
			out += src.slice(from, i);
			if (c === '\\') i++;
			out += JSON.stringify(src[i]).slice(1, -1);
			from = i + 1;
		} else if (c === '\\') i++;
	}
	return out + src.slice(from);
}

/** Find every Recipe node inside arbitrarily nested JSON-LD (@graph, arrays, mainEntity…). */
export function findRecipeNodes(data: unknown, out: O[] = [], depth = 0): O[] {
	if (!data || typeof data !== 'object' || depth > 8) return out;
	if (Array.isArray(data)) {
		for (const d of data) findRecipeNodes(d, out, depth + 1);
		return out;
	}
	const o = data as O;
	if (isTypeOf(o, 'recipe')) out.push(o);
	for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) if (o[k]) findRecipeNodes(o[k], out, depth + 1);
	return out;
}

/** The nodes a page describes once and refers to by `@id` elsewhere. */
function nodesById(data: unknown, out = new Map<string, O>(), depth = 0) {
	if (!data || typeof data !== 'object' || depth > 10) return out;
	if (!Array.isArray(data)) {
		const o = data as O;
		const id = o['@id'];
		// A bare reference ({"@id": "…"}, perhaps with its type) says nothing about the node.
		if (typeof id === 'string' && !out.has(id) && Object.keys(o).some((k) => k !== '@id' && k !== '@type')) out.set(id, o);
	}
	for (const v of Object.values(data)) nodesById(v, out, depth + 1);
	return out;
}

/**
 * Put the nodes in place of the references to them, through the lists that steps are kept in. Each node is put in
 * once (`used`): nodes that name each other several times over would otherwise multiply without end.
 */
function resolved(v: unknown, nodes: Map<string, O>, used: Set<O>, depth = 0): unknown {
	if (!v || typeof v !== 'object' || depth > 8) return v;
	if (Array.isArray(v)) return v.map((x) => resolved(x, nodes, used, depth + 1));
	const o = v as O;
	const known = typeof o['@id'] === 'string' && !Object.keys(o).some((k) => k !== '@id' && k !== '@type') ? nodes.get(o['@id']) : undefined;
	if (known && used.has(known)) return o;
	if (known) used.add(known);
	const out = { ...(known ?? o) };
	for (const k of ['itemListElement', 'steps', 'item']) if (out[k]) out[k] = resolved(out[k], nodes, used, depth + 1);
	return out;
}

/** Every recipe in the JSON-LD of a page or file, with the photos, steps and nutrition it only refers to filled in. */
export function recipesIn(data: unknown): O[] {
	const found = findRecipeNodes(data);
	if (!found.length) return found;
	const nodes = nodesById(data);
	return found.map((r) => {
		const out = { ...r };
		for (const k of ['image', 'recipeInstructions', 'instructions', 'nutrition']) if (out[k]) out[k] = resolved(out[k], nodes, new Set());
		return out;
	});
}

const textOf = (v: unknown): string => {
	if (v == null) return '';
	if (typeof v === 'string' || typeof v === 'number') return cleanText(v);
	if (Array.isArray(v)) return v.map(textOf).filter(Boolean).join(', ');
	const o = v as O;
	return cleanText(o.name ?? o.text ?? o['@value'] ?? '');
};

const list = (v: unknown): string[] => {
	if (v == null) return [];
	if (Array.isArray(v)) return v.flatMap(list);
	if (typeof v === 'string') return v.split(',').map((s) => cleanText(s)).filter(Boolean);
	const t = textOf(v);
	return t ? [t] : [];
};

function steps(v: unknown, section: string | null = null): Step[] {
	if (v == null) return [];
	if (typeof v === 'string') {
		const parts = cleanText(v).split(/\n+|(?<=\.)\s+(?=\d+\.\s)/).map((s) => s.replace(/^\d+[.)]\s*/, '').trim()).filter(Boolean);
		return parts.map((text) => ({ section, text, timerSeconds: findTimer(text) }));
	}
	if (Array.isArray(v)) return v.flatMap((x) => steps(x, section));
	const o = v as O;
	const inner = inOrder(o.itemListElement ?? o.steps ?? o.item);
	if (isTypeOf(o, 'howtosection') && inner.length) return steps(inner, textOf(o.name) || section);
	let text = cleanText(typeof o.text === 'string' ? o.text : '');
	if (!text && inner.length) {
		// A list of steps, or a list item around one. A step made of directions and tips stays one step.
		const parts = inner.some((x) => x && typeof x === 'object' && isTypeOf(x as O, 'howtostep', 'howtosection'));
		if (parts || !isTypeOf(o, 'howtostep')) return steps(inner, parts && isTypeOf(o, 'howtostep') ? textOf(o.name) || section : section);
		text = steps(inner).map((s) => s.text).join(' ');
	}
	text ||= cleanText(o.name ?? o.description ?? '');
	if (!text) return [];
	return [{ section, text, timerSeconds: parseDuration(o.timeRequired) ? parseDuration(o.timeRequired)! * 60 : findTimer(text) }];
}

/** What a list holds, by its items' positions when every one has a number. */
function inOrder(v: unknown): unknown[] {
	const items = v == null ? [] : Array.isArray(v) ? v : [v];
	const at = (x: unknown) => Number((x as O | null)?.position ?? NaN);
	return items.every((x) => !Number.isNaN(at(x))) ? [...items].sort((a, b) => at(a) - at(b)) : items;
}

function nutrition(n: O | undefined): Nutrition | null {
	if (!n || typeof n !== 'object') return null;
	const map: [keyof Nutrition, string][] = [
		['calories', 'calories'], ['protein', 'proteinContent'], ['fat', 'fatContent'], ['saturatedFat', 'saturatedFatContent'],
		['carbohydrate', 'carbohydrateContent'], ['sugar', 'sugarContent'], ['fiber', 'fiberContent'], ['sodium', 'sodiumContent'],
		['cholesterol', 'cholesterolContent']
	];
	const out: Nutrition = {};
	for (const [k, src] of map) if (n[src]) out[k] = textOf(n[src]);
	return Object.keys(out).length ? out : null;
}

export function imageUrlOf(v: unknown): string | null {
	if (!v) return null;
	if (typeof v === 'string') return v;
	if (Array.isArray(v)) {
		// The last is usually the largest; the others in order after it.
		for (const x of [v.at(-1), ...v.slice(0, -1)]) {
			const url = imageUrlOf(x);
			if (url) return url;
		}
		return null;
	}
	if (typeof v !== 'object') return null;
	const o = v as O;
	const id = o['@id'];
	// An @id is usually only a name ("…/#primaryimage"); some sites do put the photo's address there.
	return imageUrlOf(o.url) ?? imageUrlOf(o.contentUrl) ?? (typeof id === 'string' && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(id) ? id : null);
}

/** A photo's address in full, or null when it isn't one. */
function fullUrl(img: string | null, page: string): string | null {
	try {
		return img ? new URL(img, page).href : null;
	} catch {
		return null;
	}
}

export function normalizeSchemaRecipe(r: O, sourceUrl?: string | null): RecipeDraft {
	const ingredientsRaw: unknown[] = Array.isArray(r.recipeIngredient) ? r.recipeIngredient : r.recipeIngredient ? [r.recipeIngredient] : Array.isArray(r.ingredients) ? r.ingredients : [];
	const yieldRaw = r.recipeYield ?? r.yield;
	const yieldText = Array.isArray(yieldRaw) ? yieldRaw.map(String).find((s) => /\D/.test(s)) ?? String(yieldRaw[0] ?? '') : yieldRaw != null ? String(yieldRaw) : null;
	return {
		name: textOf(r.name) || 'Untitled recipe',
		description: textOf(r.description),
		sourceUrl: sourceUrl ?? (typeof r.url === 'string' ? r.url : null),
		prepMinutes: parseDuration(r.prepTime),
		cookMinutes: parseDuration(r.cookTime ?? r.performTime),
		totalMinutes: parseDuration(r.totalTime),
		servings: parseServings(yieldRaw),
		yieldText: yieldText && /\D/.test(yieldText) ? cleanText(yieldText) : null,
		nutrition: nutrition(r.nutrition),
		ingredients: ingredientsRaw.map((x) => parseIngredient(textOf(x))).filter((i) => i.food || i.note),
		steps: steps(r.recipeInstructions ?? r.instructions),
		tags: [...new Set(list(r.keywords))].slice(0, 30),
		categories: [...new Set([...list(r.recipeCategory), ...list(r.recipeCuisine)])],
		tools: list(r.tool),
		createdAt: r.datePublished ?? r.dateCreated ?? null,
		...extrasOf(r.additionalProperty)
	};
}

/** PropertyValue pairs, as Ladlewell's own JSON-LD export writes extras. */
function extrasOf(v: unknown): { extras?: Record<string, string> } {
	const props = (Array.isArray(v) ? v : v ? [v] : []).filter((p: O) => p && typeof p === 'object' && p.name != null);
	const extras = cleanExtras(props.map((p: O) => [typeof p.name === 'string' ? p.name : textOf(p.name), typeof p.value === 'object' ? p.value : p.value ?? '']));
	return Object.keys(extras).length ? { extras } : {};
}

/** Fetch a recipe page through the outbound guard; with `publicOnly`, none on a home network. */
export const fetchPage = (url: string, opts: { publicOnly?: boolean } = {}) =>
	download(url, {
		headers: {
			'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
			accept: 'text/html,application/xhtml+xml'
		},
		maxBytes: 5 * 1024 * 1024,
		publicOnly: opts.publicOnly
	});

/** Fetch a recipe page and read the recipe from it. */
export async function scrapeUrl(url: string, opts: { publicOnly?: boolean } = {}): Promise<{ draft: RecipeDraft; imageUrl: string | null }> {
	const res = await fetchPage(url, opts);
	if (!res.ok) throw new Error(`The site answered ${res.status}`);
	return extractFromHtml(res.body.toString('utf8'), res.url);
}

export function extractFromHtml(html: string, url: string): { draft: RecipeDraft; imageUrl: string | null } {
	const root = parseHtml(html, { blockTextElements: { script: true, style: false } });
	const blocks: unknown[] = [];
	for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
		try {
			blocks.push(parseJsonLd(s.text));
		} catch {
			/* sites ship broken JSON-LD surprisingly often */
		}
	}
	const og = (p: string) => root.querySelector(`meta[property="${p}"]`)?.getAttribute('content') ?? root.querySelector(`meta[name="${p}"]`)?.getAttribute('content') ?? null;
	const nodes = recipesIn(blocks);
	if (nodes.length) {
		const best = nodes.sort((a, b) => (b.recipeIngredient?.length ?? 0) - (a.recipeIngredient?.length ?? 0))[0];
		const draft = normalizeSchemaRecipe(best, url);
		return { draft, imageUrl: fullUrl(imageUrlOf(best.image), url) ?? fullUrl(og('og:image'), url) };
	}
	// Microdata fallback (itemprop=recipeIngredient etc.)
	const ingredients = outermost(root.querySelectorAll('[itemprop="recipeIngredient"], [itemprop="ingredients"]')).map((n) => n.text.trim());
	if (ingredients.length) {
		const stepsText = outermost(root.querySelectorAll('[itemprop="recipeInstructions"]')).map((n) => n.text.trim());
		const draft = normalizeSchemaRecipe(
			{
				name: root.querySelector('[itemprop="name"]')?.text ?? og('og:title') ?? root.querySelector('title')?.text,
				description: og('og:description') ?? '',
				recipeIngredient: ingredients,
				recipeInstructions: stepsText.join('\n')
			},
			url
		);
		return { draft, imageUrl: fullUrl(og('og:image'), url) };
	}
	throw new Error("Couldn't find a recipe on that page. It may not publish structured recipe data.");
}

/* ─────────────────────── Nextcloud Cookbook export ─────────────────────── */

export function isNextcloud(files: Files): boolean {
	return Object.keys(files).some((k) => /(^|\/)recipe\.json$/.test(k));
}

export function nextcloud(files: Files): ImportBundle {
	function* recipes(): Generator<ImportItem> {
		for (const k of Object.keys(files).filter((k) => /(^|\/)recipe\.json$/.test(k))) {
			const dir = k.slice(0, k.lastIndexOf('/') + 1);
			let item: ImportItem;
			try {
				const obj: O = json(files[k]);
				const img = ['full.jpg', 'full.png', 'full.webp', 'full.jpeg'].map((f) => dir + f).find((f) => files[f]);
				item = { externalId: String(obj.id ?? dir), draft: normalizeSchemaRecipe(obj), image: img ? files[img] : null };
			} catch (e) {
				item = { failed: `${k}: ${(e as Error).message}` };
			}
			yield item;
		}
	}
	return { source: 'nextcloud', recipes: recipes() };
}

export function schemaJson(data: unknown): ImportBundle {
	const nodes = recipesIn(data);
	return {
		source: 'schema-json',
		recipes: nodes.map((n, i) => ({ externalId: String(n['@id'] ?? n.url ?? n.name ?? i), draft: normalizeSchemaRecipe(n) }))
	};
}
