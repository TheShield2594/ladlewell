import { all, get, run, tx } from './db';
import { foodProfile } from './diet';
import { termSlug } from '$lib/format';
import { EMPTY_FOOD, canonFood, canonUnit, foodRecord, foodRecords, renameRecord, saveFood, unitRecords } from './foods';

export type TermKind = 'tag' | 'category' | 'tool';

export const termsWithCounts = (kind: TermKind) =>
	all<{ id: string; name: string; slug: string; count: number }>(
		`SELECT t.id, t.name, t.slug, count(rt.recipe_id) AS count FROM terms t LEFT JOIN recipe_terms rt ON rt.term_id = t.id
		 WHERE t.kind = ? GROUP BY t.id ORDER BY t.name COLLATE NOCASE`, kind
	);

/** Where a saved cookbook filter keeps each kind of term, and the meal-rule column that does (rules don't pick by tool). */
const TERM_LISTS = { tag: 'tags', category: 'categories', tool: 'tools' } as const;

/** A saved list with some of its values changed, without repeats. Null when nothing in it changes. */
function replaced(list: unknown, swap: (v: string) => string): string[] | null {
	if (!Array.isArray(list)) return null;
	const next = list.map((v) => (typeof v === 'string' ? swap(v) : v));
	return next.some((v, i) => v !== list[i]) ? [...new Set(next)] : null;
}

/** Change values in a JSON list column of the meal rules. */
function replaceInRules(column: 'categories' | 'tags' | 'foods' | 'exclude_foods', swap: (v: string) => string) {
	for (const r of all<{ id: string; list: string }>(`SELECT id, ${column} AS list FROM meal_rules`)) {
		const next = replaced(parseJson(r.list), swap);
		if (next) run(`UPDATE meal_rules SET ${column} = ? WHERE id = ?`, JSON.stringify(next), r.id);
	}
}

/**
 * Cookbooks, meal rules and the "tools we own" list keep a term's slug, not its id. They follow when it changes,
 * or a cookbook filtered on it would come up empty and a rule would match nothing.
 */
function moveSlug(kind: TermKind, from: string, to: string) {
	if (from === to) return;
	const swap = (v: string) => (v === from ? to : v);
	const key = TERM_LISTS[kind];
	for (const c of all<{ id: string; filter: string }>('SELECT id, filter FROM cookbooks')) {
		const filter = parseJson(c.filter) as Record<string, unknown> | null;
		const next = replaced(filter?.[key], swap);
		if (next) run('UPDATE cookbooks SET filter = ? WHERE id = ?', JSON.stringify({ ...filter, [key]: next }), c.id);
	}
	if (kind === 'tool') {
		for (const h of all<{ id: string; tools: string }>('SELECT id, kitchen_tools AS tools FROM households WHERE kitchen_tools IS NOT NULL')) {
			const tools = parseJson(h.tools) as { owned?: unknown } | null;
			const next = replaced(tools?.owned, swap);
			if (next) run('UPDATE households SET kitchen_tools = ? WHERE id = ?', JSON.stringify({ ...tools, owned: next }), h.id);
		}
	} else replaceInRules(kind === 'tag' ? 'tags' : 'categories', swap);
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** Rename a term; if the new name already exists, the two are merged. */
export function renameTerm(id: string, name: string) {
	const t = get<{ kind: TermKind; slug: string }>('SELECT kind, slug FROM terms WHERE id = ?', id);
	const clean = name.trim().replace(/\s+/g, ' ');
	if (!t || !clean) return;
	const slug = termSlug(clean);
	tx(() => {
		const other = get<{ id: string }>('SELECT id FROM terms WHERE kind = ? AND slug = ? AND id != ?', t.kind, slug, id);
		if (other) mergeTerms(id, other.id);
		else moveSlug(t.kind, t.slug, slug);
		run('UPDATE terms SET name = ?, slug = ? WHERE id = ?', clean, slug, other?.id ?? id);
	});
}

export function mergeTerms(fromId: string, intoId: string) {
	if (fromId === intoId) return;
	tx(() => {
		const term = (id: string) => get<{ kind: TermKind; slug: string }>('SELECT kind, slug FROM terms WHERE id = ?', id);
		const [from, into] = [term(fromId), term(intoId)];
		if (!from || !into || from.kind !== into.kind) return;
		run('INSERT OR IGNORE INTO recipe_terms (recipe_id, term_id) SELECT recipe_id, ? FROM recipe_terms WHERE term_id = ?', intoId, fromId);
		run('DELETE FROM terms WHERE id = ?', fromId);
		moveSlug(from.kind, from.slug, into.slug);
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

export const FOODS_PER_PAGE = 100;

/**
 * Foods in use or with a record, with its record's details, a page at a time: those whose name, plural or another
 * name has `q` in it.
 */
export function foods({ q = '', page = 1 }: { q?: string; page?: number } = {}) {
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
	const same = (v: string) => v.toLowerCase() === from.toLowerCase() || (canon(v) ?? v).toLowerCase() === k;
	tx(() => {
		for (const t of FOOD_TABLES) {
			const spellings = all<{ v: string }>(`SELECT DISTINCT ${column} AS v FROM ${t} WHERE ${column} IS NOT NULL`, )
				.map((r) => r.v)
				.filter(same);
			for (const v of spellings) n += Number(run(`UPDATE ${t} SET ${column} = ? WHERE ${column} = ?`, target, v).changes);
		}
		// Meal rules name foods too. They're settings rather than uses, so they aren't in the count.
		if (column === 'food' && target) {
			replaceInRules('foods', (v) => (same(v) ? target : v));
			replaceInRules('exclude_foods', (v) => (same(v) ? target : v));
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
