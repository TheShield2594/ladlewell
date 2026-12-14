import { all, get, run, tx } from './db';
import { foodProfile } from './diet';
import { slugify } from '$lib/format';
import { canonFood, canonUnit, foodRecord, foodRecords, renameRecord, saveFood, unitRecords } from './foods';

export type TermKind = 'tag' | 'category' | 'tool';

export const termsWithCounts = (kind: TermKind) =>
	all<{ id: string; name: string; slug: string; count: number }>(
		`SELECT t.id, t.name, t.slug, count(rt.recipe_id) AS count FROM terms t LEFT JOIN recipe_terms rt ON rt.term_id = t.id
		 WHERE t.kind = ? GROUP BY t.id ORDER BY t.name COLLATE NOCASE`, kind
	);

/** Rename a term; if the new name already exists, the two are merged. */
export function renameTerm(id: string, name: string) {
	const t = get<{ kind: string }>('SELECT kind FROM terms WHERE id = ?', id);
	const clean = name.trim().replace(/\s+/g, ' ');
	if (!t || !clean) return;
	const other = get<{ id: string }>('SELECT id FROM terms WHERE kind = ? AND slug = ? AND id != ?', t.kind, slugify(clean), id);
	if (other) mergeTerms(id, other.id);
	run('UPDATE terms SET name = ?, slug = ? WHERE id = ?', clean, slugify(clean), other?.id ?? id);
	if (other) run('UPDATE terms SET name = ? WHERE id = ?', clean, other.id);
}

export function mergeTerms(fromId: string, intoId: string) {
	if (fromId === intoId) return;
	tx(() => {
		run('INSERT OR IGNORE INTO recipe_terms (recipe_id, term_id) SELECT recipe_id, ? FROM recipe_terms WHERE term_id = ?', intoId, fromId);
		run('DELETE FROM terms WHERE id = ?', fromId);
	});
}

export const deleteTerm = (id: string) => run('DELETE FROM terms WHERE id = ?', id);

/** Foods and units are text on ingredients, list items and the pantry; these edit them everywhere at once. */
const FOOD_TABLES = ['recipe_ingredients', 'shopping_items', 'pantry_items'];

/** Usage keyed by the record a spelling belongs to, so "tbsp" counts toward "tablespoon". Recipes are counted once. */
function byRecord(used: { name: string; recipe_id: string | null; uses: number }[], canon: (s: string) => string | null) {
	const m = new Map<string, { name: string; ids: Set<string>; uses: number }>();
	for (const u of used) {
		const name = canon(u.name) ?? u.name;
		const k = name.toLowerCase();
		const cur = m.get(k) ?? { name, ids: new Set<string>(), uses: 0 };
		if (u.recipe_id) cur.ids.add(u.recipe_id);
		cur.uses += u.uses;
		m.set(k, cur);
	}
	return new Map([...m].map(([k, v]) => [k, { name: v.name, recipes: v.ids.size, uses: v.uses }]));
}

/** Every food in use or with a record, with its record's details. */
export function foods() {
	const used = all<{ name: string; recipe_id: string | null; uses: number }>(
		`WITH f AS (
			SELECT food, recipe_id FROM recipe_ingredients WHERE food IS NOT NULL
			UNION ALL SELECT food, NULL FROM shopping_items WHERE food IS NOT NULL
			UNION ALL SELECT food, NULL FROM pantry_items)
		 SELECT min(food) AS name, recipe_id, count(*) AS uses FROM f GROUP BY lower(food), recipe_id`
	);
	const byKey = byRecord(used, canonFood);
	const out = foodRecords().map((r) => {
		const u = byKey.get(r.name.toLowerCase());
		byKey.delete(r.name.toLowerCase());
		return { ...r, recipes: u?.recipes ?? 0, uses: u?.uses ?? 0, record: true };
	});
	for (const u of byKey.values())
		out.push({ name: u.name, plural: null, aliases: [], label: null, onHand: false, substitutes: [], allergens: null, diet: null, recipes: u.recipes, uses: u.uses, record: false });
	// What each food counts as, whether its record says or it's worked out from the name.
	return out.map((f) => ({ ...f, profile: foodProfile(f.name) })).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export function units() {
	const used = all<{ name: string; recipe_id: string | null; uses: number }>(
		`WITH u AS (
			SELECT unit, recipe_id FROM recipe_ingredients WHERE unit IS NOT NULL
			UNION ALL SELECT unit, NULL FROM shopping_items WHERE unit IS NOT NULL
			UNION ALL SELECT unit, NULL FROM pantry_items WHERE unit IS NOT NULL)
		 SELECT min(unit) AS name, recipe_id, count(*) AS uses FROM u GROUP BY lower(unit), recipe_id`
	);
	const byKey = byRecord(used, canonUnit);
	const out = unitRecords().map((r) => {
		const u = byKey.get(r.name.toLowerCase());
		byKey.delete(r.name.toLowerCase());
		return { ...r, recipes: u?.recipes ?? 0, uses: u?.uses ?? 0, record: true };
	});
	for (const u of byKey.values())
		out.push({ name: u.name, plural: null, abbreviation: null, useAbbreviation: false, fraction: true, aliases: [], recipes: u.recipes, uses: u.uses, record: false });
	return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Rename (or merge, if the new name exists) a food or unit everywhere, record included. Empty "to" deletes a unit. */
export function renameText(column: 'food' | 'unit', from: string, to: string) {
	const target = to.trim() || null;
	if (column === 'food' && !target) return 0;
	let n = 0;
	// Every spelling that reads as this food or unit (its plural, other names, abbreviation) moves with it.
	const canon = column === 'food' ? canonFood : canonUnit;
	const k = (canon(from) ?? from).toLowerCase();
	tx(() => {
		for (const t of FOOD_TABLES) {
			const spellings = all<{ v: string }>(`SELECT DISTINCT ${column} AS v FROM ${t} WHERE ${column} IS NOT NULL`, )
				.map((r) => r.v)
				.filter((v) => v.toLowerCase() === from.toLowerCase() || (canon(v) ?? v).toLowerCase() === k);
			for (const v of spellings) n += Number(run(`UPDATE ${t} SET ${column} = ? WHERE ${column} = ?`, target, v).changes);
		}
		renameRecord(column === 'food' ? 'foods' : 'units', from, target);
	});
	return n;
}

export function setAisle(food: string, aisle: string) {
	if (!food.trim()) return;
	saveFood(foodRecord(food)?.name ?? food.trim(), { label: aisle.trim() || null });
}

/** Aisle names: labels, plus any in use on a list. */
export const aisleNames = () =>
	all<{ aisle: string }>("SELECT name AS aisle FROM labels UNION SELECT DISTINCT aisle FROM shopping_items WHERE aisle IS NOT NULL ORDER BY 1 COLLATE NOCASE").map((r) => r.aisle);
