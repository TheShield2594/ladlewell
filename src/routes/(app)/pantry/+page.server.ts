import { fail } from '@sveltejs/kit';
import { all, get, run, tx, uid } from '$lib/server/db';
import { ensureList, guessAisle, lists } from '$lib/server/shopping';
import { parseIngredient } from '$lib/parse';

const STAPLES = ['salt', 'pepper', 'water', 'oil', 'olive oil', 'black pepper', 'sugar', 'ice'];

function finder(extra: string[]) {
	const have = new Set([...all<{ f: string }>('SELECT lower(food) AS f FROM pantry_items WHERE quantity IS NULL OR quantity > 0').map((r) => r.f), ...extra.map((e) => e.toLowerCase())]);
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
	const by = new Map<string, { slug: string; name: string; image: string | null; have: string[]; missing: string[] }>();
	for (const r of rows) {
		const e = by.get(r.id) ?? { slug: r.slug, name: r.name, image: r.image, have: [], missing: [] };
		(matches(r.food!) ? e.have : e.missing).push(r.food!);
		by.set(r.id, e);
	}
	return [...by.values()]
		.filter((r) => r.have.length >= 2 && r.missing.length <= 4)
		.sort((a, b) => a.missing.length - b.missing.length || b.have.length - a.have.length)
		.slice(0, 24);
}

export const load = ({ url }) => {
	const extra = (url.searchParams.get('with') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
	return {
		items: all<Record<string, any>>("SELECT * FROM pantry_items ORDER BY coalesce(location, 'zzz'), food COLLATE NOCASE"),
		locations: all<{ l: string }>('SELECT DISTINCT location AS l FROM pantry_items WHERE location IS NOT NULL ORDER BY l').map((r) => r.l),
		lists: lists(),
		ideas: finder(extra),
		extra
	};
};

const num = (v: FormDataEntryValue | null) => (v == null || v === '' ? null : Number(v));

export const actions = {
	add: async ({ request }) => {
		const f = await request.formData();
		const text = String(f.get('text') ?? '').trim();
		if (!text) return fail(400);
		const p = parseIngredient(text);
		run('INSERT INTO pantry_items (id, food, quantity, unit, location, expires_on) VALUES (?,?,?,?,?,?)',
			uid(), p.food ?? text, p.food ? p.quantity : null, p.food ? p.unit : null, String(f.get('location') || '') || null, String(f.get('expires') || '') || null);
	},
	save: async ({ request }) => {
		const f = await request.formData();
		run("UPDATE pantry_items SET food = ?, quantity = ?, unit = ?, minimum_quantity = ?, location = ?, expires_on = ?, note = ?, updated_at = datetime('now') WHERE id = ?",
			String(f.get('food')).trim(), num(f.get('quantity')), String(f.get('unit') || '') || null, num(f.get('minimum')),
			String(f.get('location') || '') || null, String(f.get('expires') || '') || null, String(f.get('note') || '') || null, f.get('id'));
	},
	use: async ({ request }) => {
		const f = await request.formData();
		const it = get<{ quantity: number | null }>('SELECT quantity FROM pantry_items WHERE id = ?', f.get('id'));
		if (it?.quantity != null) run('UPDATE pantry_items SET quantity = max(0, quantity - 1) WHERE id = ?', f.get('id'));
	},
	remove: async ({ request }) => {
		run('DELETE FROM pantry_items WHERE id = ?', String((await request.formData()).get('id')));
	},
	restock: async ({ request }) => {
		const f = await request.formData();
		const listId = String(f.get('list') || '') || ensureList();
		const low = all<Record<string, any>>('SELECT * FROM pantry_items WHERE (minimum_quantity IS NOT NULL AND coalesce(quantity, 0) < minimum_quantity) OR quantity = 0');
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
