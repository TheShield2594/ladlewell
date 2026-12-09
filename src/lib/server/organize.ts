import { all, get, run, tx } from './db';
import { slugify } from '$lib/format';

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

export function foods() {
	return all<{ name: string; recipes: number; uses: number; aisle: string | null }>(
		`WITH f AS (
			SELECT food, recipe_id FROM recipe_ingredients WHERE food IS NOT NULL
			UNION ALL SELECT food, NULL FROM shopping_items WHERE food IS NOT NULL
			UNION ALL SELECT food, NULL FROM pantry_items)
		 SELECT g.name, g.recipes, g.uses, a.aisle FROM (
		   SELECT min(food) AS name, lower(food) AS k, count(DISTINCT recipe_id) AS recipes, count(*) AS uses FROM f GROUP BY lower(food)
		 ) g LEFT JOIN aisle_overrides a ON a.food = g.k ORDER BY g.k`
	);
}

export function units() {
	return all<{ name: string; recipes: number; uses: number }>(
		`WITH u AS (
			SELECT unit, recipe_id FROM recipe_ingredients WHERE unit IS NOT NULL
			UNION ALL SELECT unit, NULL FROM shopping_items WHERE unit IS NOT NULL
			UNION ALL SELECT unit, NULL FROM pantry_items WHERE unit IS NOT NULL)
		 SELECT min(unit) AS name, count(DISTINCT recipe_id) AS recipes, count(*) AS uses FROM u GROUP BY lower(unit) ORDER BY lower(unit)`
	);
}

/** Rename (or merge, if the new name exists) a food or unit everywhere. Empty "to" deletes a unit. */
export function renameText(column: 'food' | 'unit', from: string, to: string) {
	const target = to.trim() || null;
	if (column === 'food' && !target) return 0;
	let n = 0;
	tx(() => {
		for (const t of FOOD_TABLES) n += Number(run(`UPDATE ${t} SET ${column} = ? WHERE lower(${column}) = lower(?)`, target, from).changes);
		if (column === 'food' && target) {
			const a = get<{ aisle: string }>('SELECT aisle FROM aisle_overrides WHERE food = ?', from.toLowerCase());
			if (a) {
				run('DELETE FROM aisle_overrides WHERE food = ?', from.toLowerCase());
				run('INSERT OR IGNORE INTO aisle_overrides (food, aisle) VALUES (?, ?)', target.toLowerCase(), a.aisle);
			}
		}
	});
	return n;
}

export function setAisle(food: string, aisle: string) {
	const key = food.trim().toLowerCase();
	if (!key) return;
	if (aisle.trim()) run('INSERT OR REPLACE INTO aisle_overrides (food, aisle) VALUES (?, ?)', key, aisle.trim());
	else run('DELETE FROM aisle_overrides WHERE food = ?', key);
	run('UPDATE shopping_items SET aisle = ? WHERE lower(food) = ? AND checked = 0', aisle.trim() || null, key);
}

export const aisleNames = () =>
	all<{ aisle: string }>("SELECT DISTINCT aisle FROM (SELECT aisle FROM aisle_overrides UNION SELECT aisle FROM shopping_items WHERE aisle IS NOT NULL) ORDER BY aisle").map((r) => r.aisle);
