import { all, get, run, tx, uid } from './db';
import { foodProfile } from './diet';
import { termSlug } from '$lib/format';
import { within, type Reach } from './households';
import { EMPTY_FOOD, canonFood, canonUnit, foodRecord, foodRecords, renameRecord, saveFood, unitRecords } from './foods';

export type TermKind = 'tag' | 'category' | 'tool';

/*
 * Terms, foods and units are shared by the whole server, but the recipes, lists and pantries that use them aren't:
 * every change here takes a `reach` (see households.ts), and leaves what's beyond it as it was. A name still in use
 * there stays, next to the new one.
 */

/** The recipes within reach, as SQL for a column holding a recipe's id. */
function recipesWithin(reach: Reach, col: string) {
	const w = within(reach, 'household_id');
	return reach ? { sql: `${col} IN (SELECT id FROM recipes WHERE ${w.sql})`, params: w.params } : w;
}

/** Terms with how many recipes use each. One that only recipes beyond reach use isn't listed. */
export function termsWithCounts(kind: TermKind, reach: Reach = null) {
	const w = recipesWithin(reach, 'rt.recipe_id');
	return all<{ id: string; name: string; slug: string; count: number; elsewhere: number }>(
		`SELECT t.id, t.name, t.slug, count(CASE WHEN ${w.sql} THEN rt.recipe_id END) AS count, count(rt.recipe_id) AS elsewhere
		 FROM terms t LEFT JOIN recipe_terms rt ON rt.term_id = t.id WHERE t.kind = ? GROUP BY t.id ORDER BY t.name COLLATE NOCASE`, ...w.params, kind
	).filter((t) => t.count || !t.elsewhere).map(({ elsewhere: _, ...t }) => t);
}

/** Where a saved cookbook filter keeps each kind of term, and the meal-rule column that does (rules don't pick by tool). */
const TERM_LISTS = { tag: 'tags', category: 'categories', tool: 'tools' } as const;

/** A saved list with some of its values changed, without repeats. Null when nothing in it changes. */
function replaced(list: unknown, swap: (v: string) => string): string[] | null {
	if (!Array.isArray(list)) return null;
	const next = list.map((v) => (typeof v === 'string' ? swap(v) : v));
	return next.some((v, i) => v !== list[i]) ? [...new Set(next)] : null;
}

/** Change values in a JSON list column of the meal rules. */
function replaceInRules(column: 'categories' | 'tags' | 'foods' | 'exclude_foods', swap: (v: string) => string, reach: Reach) {
	const w = within(reach, 'household_id');
	for (const r of all<{ id: string; list: string }>(`SELECT id, ${column} AS list FROM meal_rules WHERE ${w.sql}`, ...w.params)) {
		const next = replaced(parseJson(r.list), swap);
		if (next) run(`UPDATE meal_rules SET ${column} = ? WHERE id = ?`, JSON.stringify(next), r.id);
	}
}

/**
 * Cookbooks, meal rules and the "tools we own" list keep a term's slug, not its id. They follow when it changes,
 * or a cookbook filtered on it would come up empty and a rule would match nothing.
 */
function moveSlug(kind: TermKind, from: string, to: string, reach: Reach) {
	if (from === to) return;
	const swap = (v: string) => (v === from ? to : v);
	const key = TERM_LISTS[kind];
	const books = within(reach, 'household_id');
	for (const c of all<{ id: string; filter: string }>(`SELECT id, filter FROM cookbooks WHERE ${books.sql}`, ...books.params)) {
		const filter = parseJson(c.filter) as Record<string, unknown> | null;
		const next = replaced(filter?.[key], swap);
		if (next) run('UPDATE cookbooks SET filter = ? WHERE id = ?', JSON.stringify({ ...filter, [key]: next }), c.id);
	}
	if (kind === 'tool') {
		const homes = within(reach, 'id');
		for (const h of all<{ id: string; tools: string }>(`SELECT id, kitchen_tools AS tools FROM households WHERE kitchen_tools IS NOT NULL AND ${homes.sql}`, ...homes.params)) {
			const tools = parseJson(h.tools) as { owned?: unknown } | null;
			const next = replaced(tools?.owned, swap);
			if (next) run('UPDATE households SET kitchen_tools = ? WHERE id = ?', JSON.stringify({ ...tools, owned: next }), h.id);
		}
	} else replaceInRules(kind === 'tag' ? 'tags' : 'categories', swap, reach);
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** Whether recipes beyond reach use a term. */
function usedBeyond(termId: string, reach: Reach): boolean {
	if (!reach) return false;
	const w = recipesWithin(reach, 'recipe_id');
	return !!get(`SELECT 1 FROM recipe_terms WHERE term_id = ? AND NOT ${w.sql}`, termId, ...w.params);
}

/** Rename a term; if the new name already exists, the two are merged. */
export function renameTerm(id: string, name: string, reach: Reach = null) {
	const t = get<{ kind: TermKind; slug: string }>('SELECT kind, slug FROM terms WHERE id = ?', id);
	const clean = name.trim().replace(/\s+/g, ' ');
	if (!t || !clean) return;
	const slug = termSlug(clean);
	tx(() => {
		const other = get<{ id: string }>('SELECT id FROM terms WHERE kind = ? AND slug = ? AND id != ?', t.kind, slug, id);
		// In use beyond reach: the recipes within it move to a term of the new name.
		if (usedBeyond(id, reach) || (other && usedBeyond(other.id, reach))) {
			if (slug === t.slug) return;
			let into = other?.id;
			if (!into) run('INSERT INTO terms (id, kind, name, slug) VALUES (?, ?, ?, ?)', (into = uid()), t.kind, clean, slug);
			return mergeTerms(id, into, reach);
		}
		if (other) mergeTerms(id, other.id, reach);
		else moveSlug(t.kind, t.slug, slug, reach);
		run('UPDATE terms SET name = ?, slug = ? WHERE id = ?', clean, slug, other?.id ?? id);
	});
}

export function mergeTerms(fromId: string, intoId: string, reach: Reach = null) {
	if (fromId === intoId) return;
	tx(() => {
		const term = (id: string) => get<{ kind: TermKind; slug: string }>('SELECT kind, slug FROM terms WHERE id = ?', id);
		const [from, into] = [term(fromId), term(intoId)];
		if (!from || !into || from.kind !== into.kind) return;
		const w = recipesWithin(reach, 'recipe_id');
		run(`INSERT OR IGNORE INTO recipe_terms (recipe_id, term_id) SELECT recipe_id, ? FROM recipe_terms WHERE term_id = ? AND ${w.sql}`, intoId, fromId, ...w.params);
		deleteTerm(fromId, reach);
		moveSlug(from.kind, from.slug, into.slug, reach);
	});
}

export function deleteTerm(id: string, reach: Reach = null) {
	if (!usedBeyond(id, reach)) return void run('DELETE FROM terms WHERE id = ?', id);
	const w = recipesWithin(reach, 'recipe_id');
	run(`DELETE FROM recipe_terms WHERE term_id = ? AND ${w.sql}`, id, ...w.params);
}

/** Foods and units are text on ingredients, list items and the pantry; these edit them everywhere at once. */
const foodTables = (reach: Reach) => {
	const lists = within(reach, 'household_id');
	return [
		{ table: 'recipe_ingredients', ...recipesWithin(reach, 'recipe_id') },
		{ table: 'shopping_items', ...(reach ? { sql: `list_id IN (SELECT id FROM shopping_lists WHERE ${lists.sql})`, params: lists.params } : lists) },
		{ table: 'pantry_items', ...lists }
	];
};

/** Where a food or unit is used within reach, by spelling and recipe. */
function usesOf(column: 'food' | 'unit', reach: Reach) {
	const [recipes, ...others] = foodTables(reach);
	return all<{ name: string; recipe_id: string | null; uses: number }>(
		`WITH u AS (
			SELECT ${column} AS v, recipe_id FROM ${recipes.table} WHERE ${column} IS NOT NULL AND ${recipes.sql}
			${others.map((t) => `UNION ALL SELECT ${column}, NULL FROM ${t.table} WHERE ${column} IS NOT NULL AND ${t.sql}`).join(' ')})
		 SELECT min(v) AS name, recipe_id, count(*) AS uses FROM u GROUP BY lower(v), recipe_id`,
		...recipes.params, ...others.flatMap((t) => t.params)
	);
}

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

export const FOODS_PER_PAGE = 100;

/**
 * Foods in use or with a record, with its record's details, a page at a time: those whose name, plural or another
 * name has `q` in it.
 */
export function foods({ q = '', page = 1, reach = null }: { q?: string; page?: number; reach?: Reach } = {}) {
	const byKey = byRecord(usesOf('food', reach), canonFood);
	const out = foodRecords().map((r) => {
		const u = byKey.get(r.name.toLowerCase());
		byKey.delete(r.name.toLowerCase());
		return { ...r, recipes: u?.recipes ?? 0, uses: u?.uses ?? 0, record: true };
	});
	for (const u of byKey.values())
		out.push({ name: u.name, ...EMPTY_FOOD, recipes: u.recipes, uses: u.uses, record: false });
	const wanted = q.trim().toLowerCase();
	const found = out
		.filter((f) => !wanted || [f.name, f.plural, ...f.aliases].some((n) => n?.toLowerCase().includes(wanted)))
		.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
	const pages = Math.max(1, Math.ceil(found.length / FOODS_PER_PAGE));
	const at = Math.min(pages, Math.max(1, Math.floor(page) || 1));
	return {
		page: at,
		pages,
		// What each food counts as, whether its record says or it's worked out from the name.
		items: found.slice((at - 1) * FOODS_PER_PAGE, at * FOODS_PER_PAGE).map((f) => ({ ...f, profile: foodProfile(f.name) }))
	};
}

export function units(reach: Reach = null) {
	const byKey = byRecord(usesOf('unit', reach), canonUnit);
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
export function renameText(column: 'food' | 'unit', from: string, to: string, reach: Reach = null) {
	const target = to.trim() || null;
	if (column === 'food' && !target) return 0;
	let n = 0;
	// Every spelling that reads as this food or unit (its plural, other names, abbreviation) moves with it.
	const canon = column === 'food' ? canonFood : canonUnit;
	const k = (canon(from) ?? from).toLowerCase();
	const same = (v: string) => v.toLowerCase() === from.toLowerCase() || (canon(v) ?? v).toLowerCase() === k;
	tx(() => {
		for (const t of foodTables(reach)) {
			const spellings = all<{ v: string }>(`SELECT DISTINCT ${column} AS v FROM ${t.table} WHERE ${column} IS NOT NULL AND ${t.sql}`, ...t.params)
				.map((r) => r.v)
				.filter(same);
			for (const v of spellings) n += Number(run(`UPDATE ${t.table} SET ${column} = ? WHERE ${column} = ? AND ${t.sql}`, target, v, ...t.params).changes);
		}
		// Meal rules name foods too. They're settings rather than uses, so they aren't in the count.
		if (column === 'food' && target) {
			replaceInRules('foods', (v) => (same(v) ? target : v), reach);
			replaceInRules('exclude_foods', (v) => (same(v) ? target : v), reach);
		}
		// Still in use beyond reach: its record stays for them, and the new name gets a copy.
		const stays = !!reach && usesOf(column, null).some((u) => same(u.name));
		renameRecord(column === 'food' ? 'foods' : 'units', from, target, stays);
	});
	return n;
}

export function setAisle(food: string, aisle: string, reach: Reach = null) {
	if (!food.trim()) return;
	saveFood(foodRecord(food)?.name ?? food.trim(), { label: aisle.trim() || null }, reach);
}

/** Aisle names: labels, plus any in use on a list. */
export function aisleNames(reach: Reach = null) {
	const items = foodTables(reach)[1];
	return all<{ aisle: string }>(`SELECT name AS aisle FROM labels UNION SELECT DISTINCT aisle FROM shopping_items WHERE aisle IS NOT NULL AND ${items.sql} ORDER BY 1 COLLATE NOCASE`, ...items.params).map((r) => r.aisle);
}
