import { fail } from '@sveltejs/kit';
import { all, get, run, tx, uid } from '$lib/server/db';
import { ensureList, guessAisle, lists } from '$lib/server/shopping';
import { parseIngredient } from '$lib/parse';
import { canonFood, normalizeIngredient } from '$lib/server/foods';
import { listTerms } from '$lib/server/recipes';

/** The kitchen tools a household has, for the finder. Until someone picks them, tools aren't considered. */
type ToolPrefs = { picked: boolean; owned: string[]; hideMissing: boolean };
function toolPrefs(hid: string): ToolPrefs {
	try {
		const v = JSON.parse(get<{ value: string }>('SELECT value FROM settings WHERE key = ?', `tools:${hid}`)?.value ?? 'null');
		if (v) return { picked: true, owned: Array.isArray(v.owned) ? v.owned.map(String) : [], hideMissing: !!v.hideMissing };
	} catch {
		/* fall through */
	}
	return { picked: false, owned: [], hideMissing: false };
}

const STAPLES = ['salt', 'pepper', 'water', 'oil', 'olive oil', 'black pepper', 'sugar', 'ice'];

function finder(extra: string[], hid: string, tools: ToolPrefs) {
	const have = new Set([
		...all<{ f: string }>('SELECT food AS f FROM pantry_items WHERE household_id = ? AND (quantity IS NULL OR quantity > 0) UNION SELECT name FROM foods WHERE on_hand = 1', hid).map((r) => canonFood(r.f)!.toLowerCase()),
		...extra.map((e) => canonFood(e)!.toLowerCase())
	]);
	if (!have.size) return [];
	const singular = (s: string) => s.replace(/(oes|ies|es|s)$/, (m) => (m === 'ies' ? 'y' : m === 'oes' ? 'o' : ''));
	const haveList = [...have].map(singular);
	const matches = (food: string) => {
		const f = singular(food.toLowerCase());
		return STAPLES.includes(f) || haveList.some((h) => h === f || f.includes(h) || h.includes(f));
	};
	const rows = all<{ id: string; slug: string; name: string; image: string | null; food: string | null }>(
		'SELECT r.id, r.slug, r.name, r.image, i.food FROM recipes r JOIN recipe_ingredients i ON i.recipe_id = r.id WHERE i.food IS NOT NULL'
	);
	const by = new Map<string, { slug: string; name: string; image: string | null; have: string[]; missing: string[]; missingTools: string[] }>();
	for (const r of rows) {
		const e = by.get(r.id) ?? { slug: r.slug, name: r.name, image: r.image, have: [], missing: [], missingTools: [] };
		(matches(canonFood(r.food)!) ? e.have : e.missing).push(r.food!);
		by.set(r.id, e);
	}
	if (tools.picked) {
		const owned = new Set(tools.owned);
		const needs = all<{ id: string; name: string; slug: string }>(
			"SELECT rt.recipe_id AS id, t.name, t.slug FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE t.kind = 'tool'"
		);
		for (const n of needs) if (!owned.has(n.slug)) by.get(n.id)?.missingTools.push(n.name);
	}
	// Recipes needing a tool you don't have come after those you can make with what's in the kitchen, or not at all.
	return [...by.values()]
		.filter((r) => r.have.length >= 2 && r.missing.length <= 4 && !(tools.hideMissing && r.missingTools.length))
		.sort((a, b) => a.missingTools.length - b.missingTools.length || a.missing.length - b.missing.length || b.have.length - a.have.length)
		.slice(0, 24);
}

export const load = ({ url, locals }) => {
	const hid = locals.user!.householdId;
	const extra = (url.searchParams.get('with') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
	const tools = toolPrefs(hid);
	return {
		tools,
		allTools: listTerms('tool'),
		items: all<Record<string, any>>("SELECT * FROM pantry_items WHERE household_id = ? ORDER BY coalesce(location, 'zzz'), food COLLATE NOCASE", hid),
		locations: all<{ l: string }>('SELECT DISTINCT location AS l FROM pantry_items WHERE household_id = ? AND location IS NOT NULL ORDER BY l', hid).map((r) => r.l),
		lists: lists(hid),
		ideas: finder(extra, hid, tools),
		extra
	};
};

const num = (v: FormDataEntryValue | null) => (v == null || v === '' ? null : Number(v));

export const actions = {
	tools: async ({ request, locals }) => {
		const f = await request.formData();
		const known = new Set(listTerms('tool').map((t) => t.slug));
		const owned = [...new Set(f.getAll('tool').map(String))].filter((s) => known.has(s));
		run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', `tools:${locals.user!.householdId}`, JSON.stringify({ owned, hideMissing: f.get('hideMissing') === 'on' }));
		return { toolsSaved: true };
	},
	add: async ({ request, locals }) => {
		const f = await request.formData();
		const text = String(f.get('text') ?? '').trim();
		if (!text) return fail(400);
		const p = normalizeIngredient(parseIngredient(text));
		run('INSERT INTO pantry_items (id, food, quantity, unit, location, expires_on, household_id) VALUES (?,?,?,?,?,?,?)',
			uid(), p.food ?? text, p.food ? p.quantity : null, p.food ? p.unit : null, String(f.get('location') || '') || null, String(f.get('expires') || '') || null, locals.user!.householdId);
	},
	save: async ({ request, locals }) => {
		const f = await request.formData();
		run("UPDATE pantry_items SET food = ?, quantity = ?, unit = ?, minimum_quantity = ?, location = ?, expires_on = ?, note = ?, updated_at = datetime('now') WHERE id = ? AND household_id = ?",
			String(f.get('food')).trim(), num(f.get('quantity')), String(f.get('unit') || '') || null, num(f.get('minimum')),
			String(f.get('location') || '') || null, String(f.get('expires') || '') || null, String(f.get('note') || '') || null, f.get('id'), locals.user!.householdId);
	},
	use: async ({ request, locals }) => {
		const f = await request.formData();
		const it = get<{ quantity: number | null }>('SELECT quantity FROM pantry_items WHERE id = ? AND household_id = ?', f.get('id'), locals.user!.householdId);
		if (it?.quantity != null) run('UPDATE pantry_items SET quantity = max(0, quantity - 1) WHERE id = ? AND household_id = ?', f.get('id'), locals.user!.householdId);
	},
	remove: async ({ request, locals }) => {
		run('DELETE FROM pantry_items WHERE id = ? AND household_id = ?', String((await request.formData()).get('id')), locals.user!.householdId);
	},
	restock: async ({ request, locals }) => {
		const f = await request.formData();
		const listId = ensureList(locals.user!.householdId, String(f.get('list') || ''));
		const low = all<Record<string, any>>('SELECT * FROM pantry_items WHERE household_id = ? AND ((minimum_quantity IS NOT NULL AND coalesce(quantity, 0) < minimum_quantity) OR quantity = 0)', locals.user!.householdId);
		tx(() => {
			for (const i of low) {
				if (get("SELECT 1 FROM shopping_items WHERE list_id = ? AND checked = 0 AND lower(food) = lower(?)", listId, i.food)) continue;
				const need = i.minimum_quantity != null ? Math.max(i.minimum_quantity - (i.quantity ?? 0), 1) : null;
				run('INSERT INTO shopping_items (id, list_id, position, quantity, unit, food, aisle) VALUES (?,?,?,?,?,?,?)', uid(), listId, 9999, need, i.unit, i.food, guessAisle(i.food));
			}
		});
		return { restocked: low.length, listId };
	}
};
