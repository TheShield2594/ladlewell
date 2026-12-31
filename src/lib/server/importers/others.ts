/** Paprika (.paprikarecipes), Tandoor (zip of zips), Plan to Eat / generic CSV. */
import { cleanText, findTimer, parseDuration, parseIngredient, parseServings } from '$lib/parse';
import type { RecipeDraft } from '$lib/types';
import { contentId, identify } from './identity';
import { firstBy, lines } from './shared';
import type { ImportBundle, ImportItem } from './types';
import { allowance, gunzip, isGzip, json, text, unzip, type Files } from './zip';

type O = Record<string, any>;

/** One entry of an archive. A damaged one is counted and named in the import's log; the rest still come in. */
function readable(name: string, read: () => ImportItem | null): ImportItem | null {
	try {
		return read();
	} catch (e) {
		return { failed: `${name}: ${(e as Error).message}` };
	}
}

/* ─────────────── Paprika: zip of gzipped JSON, photo as base64 ─────────────── */

export const isPaprika = (files: Files) => Object.keys(files).some((k) => k.endsWith('.paprikarecipe'));

export function paprikaRecipe(r: O): RecipeDraft {
	let section: string | null = null;
	const ingredients = lines(r.ingredients).flatMap((l) => {
		// Paprika has no sections; people write "FOR THE SAUCE:" lines
		if (/^[^\d]{2,40}:$/.test(l) || /^#+\s/.test(l)) {
			section = l.replace(/^#+\s*/, '').replace(/:$/, '');
			return [];
		}
		return [{ ...parseIngredient(l), section }];
	});
	const steps = String(r.directions ?? '')
		.split(/\r?\n\s*\r?\n|\r?\n(?=\s*\d+[.)]\s)/)
		.map((s) => s.trim().replace(/^\d+[.)]\s*/, ''))
		.filter(Boolean)
		.map((text) => ({ text, timerSeconds: findTimer(text) }));
	return {
		name: r.name ?? 'Untitled recipe',
		description: cleanText(r.description ?? ''),
		sourceUrl: r.source_url || null,
		prepMinutes: parseDuration(r.prep_time),
		cookMinutes: parseDuration(r.cook_time),
		totalMinutes: parseDuration(r.total_time),
		servings: parseServings(r.servings),
		yieldText: r.servings && /\D/.test(String(r.servings)) ? String(r.servings) : null,
		ingredients,
		steps,
		notes: r.notes ? [{ title: '', text: String(r.notes) }] : [],
		nutrition: r.nutritional_info ? null : null,
		categories: Array.isArray(r.categories) ? r.categories.map(String) : [],
		createdAt: r.created ?? null
	};
}

export function paprika(files: Files): ImportBundle {
	function* recipes(): Generator<ImportItem> {
		const left = allowance(files);
		for (const k of Object.keys(files).filter((k) => k.endsWith('.paprikarecipe'))) {
			const item = readable(k, () => {
				const raw = files[k];
				const r: O = json(isGzip(raw) ? gunzip(raw, left) : raw);
				if (!r.name) return null;
				const draft = paprikaRecipe(r);
				if (r.nutritional_info) draft.notes = [...(draft.notes ?? []), { title: 'Nutrition', text: String(r.nutritional_info) }];
				return {
					externalId: String(r.uid ?? r.hash ?? r.name),
					draft,
					image: r.photo_data ? Uint8Array.from(Buffer.from(r.photo_data, 'base64')) : null,
					rating: r.rating ? Number(r.rating) : null,
					favorite: !!r.on_favorites
				};
			});
			if (item) yield item;
		}
	}
	return { source: 'paprika', recipes: recipes() };
}

/* ─────────────── Tandoor: outer zip containing one zip per recipe ─────────────── */

export function isTandoor(files: Files) {
	const keys = Object.keys(files);
	return keys.length > 0 && keys.every((k) => k.endsWith('.zip'));
}

export function tandoorRecipe(r: O): RecipeDraft {
	const ingredients: RecipeDraft['ingredients'] = [];
	const steps: RecipeDraft['steps'] = [];
	for (const s of r.steps ?? []) {
		const section = s.name ? String(s.name) : null;
		for (const i of s.ingredients ?? []) {
			if (i.is_header) {
				ingredients.push({ section: i.note || i.food?.name || section, note: '' });
				continue;
			}
			const qty = Number(i.amount ?? 0) || null;
			const food = i.food ? (qty && qty > 1 && i.food.plural_name ? i.food.plural_name : i.food.name) : null;
			const unit = i.unit ? (qty && qty > 1 && i.unit.plural_name ? i.unit.plural_name : i.unit.name) : null;
			ingredients.push(food ? { section, quantity: i.no_amount ? null : qty, unit, food, note: i.note || null, originalText: i.original_text ?? null } : { ...parseIngredient(i.note ?? i.original_text ?? ''), section });
		}
		const text = String(s.instruction ?? '').trim();
		if (text) steps.push({ section, text, timerSeconds: s.time ? Number(s.time) * 60 : findTimer(text) });
	}
	const working = Number(r.working_time ?? 0) || null;
	const waiting = Number(r.waiting_time ?? 0) || 0;
	return {
		name: r.name ?? 'Untitled recipe',
		description: r.description ?? '',
		sourceUrl: r.source_url ?? null,
		prepMinutes: working,
		cookMinutes: waiting || null,
		totalMinutes: working || waiting ? (working ?? 0) + waiting : null,
		servings: Number(r.servings ?? 0) || null,
		yieldText: r.servings_text || null,
		ingredients,
		steps,
		tags: (r.keywords ?? []).map((k: O) => k.name ?? k).filter(Boolean),
		nutrition: r.nutrition ? { calories: r.nutrition.calories ? String(r.nutrition.calories) : undefined, protein: r.nutrition.proteins ? `${r.nutrition.proteins} g` : undefined, fat: r.nutrition.fats ? `${r.nutrition.fats} g` : undefined, carbohydrate: r.nutrition.carbohydrates ? `${r.nutrition.carbohydrates} g` : undefined } : null
	};
}

export function tandoor(files: Files): ImportBundle {
	function* recipes(): Generator<ImportItem> {
		const left = allowance(files);
		for (const k of Object.keys(files)) {
			const item = readable(k, () => {
				const inner = unzip(files[k], left);
				const jk = Object.keys(inner).find((x) => x.endsWith('.json'));
				if (!jk) return null;
				const r = json(inner[jk]);
				const img = Object.keys(inner).find((x) => /(^|\/)image\.(jpe?g|png|webp|gif)$/i.test(x));
				const draft = tandoorRecipe(r);
				// Exports leave the id out, and two recipes may well have the same name.
				return { ...(r.id != null ? { externalId: String(r.id) } : { externalId: contentId(draft), formerIds: [String(r.name ?? k)] }), draft, image: img ? inner[img] : null };
			});
			if (item) yield item;
		}
	}
	return { source: 'tandoor', recipes: recipes() };
}

/* ─────────────── CSV (Plan to Eat and friends) ─────────────── */

export function parseCsv(src: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let q = false;
	for (let i = 0; i < src.length; i++) {
		const c = src[i];
		if (q) {
			if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
			else if (c === '"') q = false;
			else field += c;
		} else if (c === '"') q = true;
		else if (c === ',') { row.push(field); field = ''; }
		else if (c === '\n' || c === '\r') {
			if (c === '\r' && src[i + 1] === '\n') i++;
			row.push(field); rows.push(row); row = []; field = '';
		} else field += c;
	}
	if (field || row.length) { row.push(field); rows.push(row); }
	return rows.filter((r) => r.some((f) => f.trim()));
}

export function csv(src: string): ImportBundle {
	const [header, ...rows] = parseCsv(src.replace(/^﻿/, ''));
	const h = header.map((x) => x.trim().toLowerCase());
	const at = firstBy(h.keys(), (i) => h[i]);
	const col = (row: string[], ...names: string[]) => {
		for (const n of names) {
			const cell = row[at.get(n) ?? -1]?.trim();
			if (cell) return cell;
		}
		return '';
	};
	if (!h.includes('title') && !h.includes('name')) throw new Error('CSV needs a "Title" or "Name" column');
	const found = rows.map((row) => {
		const source = col(row, 'source');
		return {
			// "Source" is often a person or a book, which any number of recipes share.
			link: col(row, 'url', 'source url') || (/^https?:\/\//i.test(source) ? source : null),
			source,
			draft: {
				name: col(row, 'title', 'name'),
				description: col(row, 'description', 'notes'),
				sourceUrl: col(row, 'url', 'source url', 'source') || null,
				prepMinutes: parseDuration(col(row, 'prep time', 'preptime')),
				cookMinutes: parseDuration(col(row, 'cook time', 'cooktime')),
				totalMinutes: parseDuration(col(row, 'total time', 'totaltime')),
				servings: parseServings(col(row, 'servings', 'yield')),
				ingredients: lines(col(row, 'ingredients')).map(parseIngredient),
				steps: lines(col(row, 'directions', 'instructions', 'method')).map((text) => ({ text, timerSeconds: findTimer(text) })),
				tags: col(row, 'tags').split(/[,;]/).map((s) => s.trim()).filter(Boolean),
				categories: col(row, 'course', 'category', 'cuisine').split(/[,;]/).map((s) => s.trim()).filter(Boolean)
			} satisfies RecipeDraft
		};
	});
	const ids = identify(found);
	return {
		source: 'csv',
		// Imports used to go by the source alone.
		recipes: found.map(({ draft, source }, n) => ({ ...ids[n], formerIds: [...ids[n].formerIds!, ...(source ? [source] : [])], draft }))
	};
}

export { text };
