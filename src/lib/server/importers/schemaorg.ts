/** schema.org/Recipe (JSON-LD) — used by URL import, Nextcloud Cookbook, and generic JSON. */
import { cleanExtras } from '$lib/extras';
import { parse as parseHtml } from 'node-html-parser';
import { cleanText, findTimer, parseDuration, parseIngredient, parseServings } from '$lib/parse';
import type { Nutrition, RecipeDraft, Step } from '$lib/types';
import type { ImportBundle, ImportedRecipe } from './types';
import { json, type Files } from './zip';
import { download } from '../outbound';

type O = Record<string, any>;

const isRecipeType = (t: unknown) => (Array.isArray(t) ? t : [t]).some((x) => String(x).toLowerCase() === 'recipe');

/** Find every Recipe node inside arbitrarily nested JSON-LD (@graph, arrays, mainEntity…). */
export function findRecipeNodes(data: unknown, out: O[] = [], depth = 0): O[] {
	if (!data || typeof data !== 'object' || depth > 8) return out;
	if (Array.isArray(data)) {
		for (const d of data) findRecipeNodes(d, out, depth + 1);
		return out;
	}
	const o = data as O;
	if (isRecipeType(o['@type'])) out.push(o);
	for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) if (o[k]) findRecipeNodes(o[k], out, depth + 1);
	return out;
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
	if (typeof v === 'string') return v.split(/\s*,\s*/).map((s) => cleanText(s)).filter(Boolean);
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
	if (isTypeOf(o, 'HowToSection')) return steps(o.itemListElement ?? o.steps, textOf(o.name) || section);
	const text = cleanText(o.text ?? o.name ?? o.description ?? '');
	if (!text) return [];
	return [{ section, text, timerSeconds: parseDuration(o.timeRequired) ? parseDuration(o.timeRequired)! * 60 : findTimer(text) }];
}

const isTypeOf = (o: O, t: string) => (Array.isArray(o['@type']) ? o['@type'] : [o['@type']]).includes(t);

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
	if (Array.isArray(v)) return imageUrlOf(v[v.length > 1 ? v.length - 1 : 0]) ?? imageUrlOf(v[0]);
	const o = v as O;
	return o.url ?? o.contentUrl ?? o['@id'] ?? null;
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

/** Fetch a recipe page through the outbound guard. */
export const fetchPage = (url: string) =>
	download(url, {
		headers: {
			'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
			accept: 'text/html,application/xhtml+xml'
		},
		maxBytes: 5 * 1024 * 1024
	});

/** Fetch a recipe page and read the recipe from it. */
export async function scrapeUrl(url: string): Promise<{ draft: RecipeDraft; imageUrl: string | null }> {
	const res = await fetchPage(url);
	if (!res.ok) throw new Error(`The site answered ${res.status}`);
	return extractFromHtml(res.body.toString('utf8'), res.url);
}

export function extractFromHtml(html: string, url: string): { draft: RecipeDraft; imageUrl: string | null } {
	const root = parseHtml(html, { blockTextElements: { script: true, style: false } });
	const nodes: O[] = [];
	for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
		try {
			findRecipeNodes(JSON.parse(s.text.trim().replace(/^\s*<!--|-->\s*$/g, '')), nodes);
		} catch {
			/* sites ship broken JSON-LD surprisingly often */
		}
	}
	const og = (p: string) => root.querySelector(`meta[property="${p}"]`)?.getAttribute('content') ?? root.querySelector(`meta[name="${p}"]`)?.getAttribute('content') ?? null;
	if (nodes.length) {
		const best = nodes.sort((a, b) => (b.recipeIngredient?.length ?? 0) - (a.recipeIngredient?.length ?? 0))[0];
		const draft = normalizeSchemaRecipe(best, url);
		const img = imageUrlOf(best.image) ?? og('og:image');
		return { draft, imageUrl: img ? new URL(img, url).href : null };
	}
	// Microdata fallback (itemprop=recipeIngredient etc.)
	const ingredients = root.querySelectorAll('[itemprop="recipeIngredient"], [itemprop="ingredients"]').map((n) => n.text.trim());
	if (ingredients.length) {
		const stepsText = root.querySelectorAll('[itemprop="recipeInstructions"]').map((n) => n.text.trim());
		const draft = normalizeSchemaRecipe(
			{
				name: root.querySelector('[itemprop="name"]')?.text ?? og('og:title') ?? root.querySelector('title')?.text,
				description: og('og:description') ?? '',
				recipeIngredient: ingredients,
				recipeInstructions: stepsText.join('\n')
			},
			url
		);
		const img = og('og:image');
		return { draft, imageUrl: img ? new URL(img, url).href : null };
	}
	throw new Error("Couldn't find a recipe on that page. It may not publish structured recipe data.");
}

/* ─────────────────────── Nextcloud Cookbook export ─────────────────────── */

export function isNextcloud(files: Files): boolean {
	return Object.keys(files).some((k) => /(^|\/)recipe\.json$/.test(k));
}

export function nextcloud(files: Files): ImportBundle {
	function* recipes(): Generator<ImportedRecipe> {
		for (const k of Object.keys(files).filter((k) => /(^|\/)recipe\.json$/.test(k))) {
			const dir = k.slice(0, k.lastIndexOf('/') + 1);
			let obj: O;
			try {
				obj = json(files[k]);
			} catch {
				continue;
			}
			const img = ['full.jpg', 'full.png', 'full.webp', 'full.jpeg'].map((f) => dir + f).find((f) => files[f]);
			yield { externalId: String(obj.id ?? dir), draft: normalizeSchemaRecipe(obj), image: img ? files[img] : null };
		}
	}
	return { source: 'nextcloud', recipes: recipes() };
}

export function schemaJson(data: unknown): ImportBundle {
	const nodes = findRecipeNodes(data);
	return {
		source: 'schema-json',
		recipes: nodes.map((n, i) => ({ externalId: String(n['@id'] ?? n.url ?? n.name ?? i), draft: normalizeSchemaRecipe(n) }))
	};
}
