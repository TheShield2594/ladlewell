import { error, fail } from '@sveltejs/kit';
import { all, get, run, tx, uid } from '$lib/server/db';
import { DEFAULT_AISLES, labelOrder, listRecipeRefs, ownList, removeRecipeFromList, setLabelOrder } from '$lib/server/shopping';
import { labelColors, metaFor } from '$lib/server/foods';
import { aisleNames } from '$lib/server/organize';
import { translate } from '$lib/i18n/core';

function guard(id: string, locals: App.Locals) {
	const list = ownList(id, locals.user!.householdId);
	const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the key
	if (!list) throw error(404, t('List not found'));
	return list;
}

export const load = ({ params, locals }) => {
	const list = guard(params.id, locals);
	const items = all<Record<string, any>>(
		`SELECT i.*, r.name AS recipe_name, r.slug AS recipe_slug FROM shopping_items i LEFT JOIN recipes r ON r.id = i.recipe_id
		 WHERE i.list_id = ? ORDER BY i.checked, coalesce(i.aisle, 'zzz'), i.position`, params.id
	).map((i) => ({ ...i, meta: metaFor(i.food, i.unit) }) as Record<string, any>);
	return {
		list, items,
		aisles: [...new Set([...DEFAULT_AISLES, ...aisleNames()])],
		recipes: listRecipeRefs(params.id),
		order: labelOrder(params.id),
		colors: labelColors()
	};
};

export const actions = {
	rename: async ({ request, params, locals }) => {
		guard(params.id, locals);
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (name) run('UPDATE shopping_lists SET name = ? WHERE id = ?', name, params.id);
	},
	clear: async ({ params, locals }) => {
		guard(params.id, locals);
		run('DELETE FROM shopping_items WHERE list_id = ? AND checked = 1', params.id);
	},
	putAway: async ({ params, locals }) => {
		guard(params.id, locals);
		// Checked items go into the pantry (merging with what's there), then leave the list.
		const items = all<Record<string, any>>('SELECT * FROM shopping_items WHERE list_id = ? AND checked = 1', params.id);
		let n = 0;
		tx(() => {
			for (const i of items) {
				if (!i.food) continue;
				const have = get<{ id: string; quantity: number | null }>("SELECT id, quantity FROM pantry_items WHERE household_id = ? AND lower(food) = lower(?) AND coalesce(unit,'') = coalesce(?,'')", locals.user!.householdId, i.food, i.unit);
				if (have) run("UPDATE pantry_items SET quantity = ?, updated_at = datetime('now') WHERE id = ?", have.quantity != null && i.quantity != null ? have.quantity + i.quantity : (have.quantity ?? i.quantity), have.id);
				else run('INSERT INTO pantry_items (id, food, quantity, unit, household_id) VALUES (?,?,?,?,?)', uid(), i.food, i.quantity, i.unit, locals.user!.householdId);
				n++;
			}
			run('DELETE FROM shopping_items WHERE list_id = ? AND checked = 1', params.id);
		});
		return { putAway: n };
	},
	removeRecipe: async ({ request, params, locals }) => {
		guard(params.id, locals);
		const n = removeRecipeFromList(params.id, String((await request.formData()).get('recipe') ?? ''));
		return { removed: n };
	},
	order: async ({ request, params, locals }) => {
		guard(params.id, locals);
		try {
			const order = JSON.parse(String((await request.formData()).get('order') ?? '[]'));
			if (Array.isArray(order)) setLabelOrder(params.id, order);
		} catch {
			return fail(400);
		}
	},
	uncheckAll: async ({ params, locals }) => {
		guard(params.id, locals);
		run('UPDATE shopping_items SET checked = 0 WHERE list_id = ?', params.id);
	}
};
