import { error, json } from '@sveltejs/kit';
import { all, get, run } from '$lib/server/db';
import { parseIngredient } from '$lib/parse';
import { guessAisle, labelOrder, listRecipeRefs, ownList, reconcileSources, removeRecipeFromList } from '$lib/server/shopping';
import { normalizeIngredient } from '$lib/server/foods';
import { setAisle } from '$lib/server/organize';
import { emit } from '$lib/server/webhooks';

/** Batched item operations. The client queues these while offline and replays them in order. */
type Op =
	| { op: 'add'; id: string; text: string }
	| { op: 'check'; id: string; checked: boolean }
	| { op: 'delete'; id: string }
	| { op: 'edit'; id: string; text: string }
	| { op: 'aisle'; id: string; aisle: string | null; remember?: boolean }
	| { op: 'order'; ids: string[] }
	| { op: 'removeRecipe'; recipeId: string };

export const POST = async ({ params, request, locals }) => {
	if (!ownList(params.id, locals.user!.householdId)) throw error(404);
	const ops: Op[] = await request.json();
	for (const o of ops.slice(0, 500)) {
		if (o.op === 'add' || o.op === 'edit') {
			const p = normalizeIngredient(parseIngredient(o.text));
			const food = p.food ?? p.note ?? o.text.trim();
			if (!food) continue;
			if (o.op === 'add') {
				if (get('SELECT 1 FROM shopping_items WHERE id = ?', o.id)) continue; // replayed
				const pos = (get<{ p: number }>('SELECT coalesce(max(position),0)+1 AS p FROM shopping_items WHERE list_id = ?', params.id)?.p ?? 0);
				run('INSERT INTO shopping_items (id, list_id, position, quantity, unit, food, note, aisle) VALUES (?,?,?,?,?,?,?,?)',
					o.id, params.id, pos, p.food ? p.quantity : null, p.food ? p.unit : null, food, p.food ? p.note : null, guessAisle(food));
			} else {
				const before = get<{ food: string | null; unit: string | null }>('SELECT food, unit FROM shopping_items WHERE id = ? AND list_id = ?', o.id, params.id);
				if (!before) continue;
				const unit = p.food ? p.unit : null;
				run('UPDATE shopping_items SET quantity = ?, unit = ?, food = ?, note = ? WHERE id = ? AND list_id = ?',
					p.food ? p.quantity : null, unit, food, p.food ? p.note : null, o.id, params.id);
				reconcileSources(o.id, before, { food, unit: unit ?? null });
			}
		} else if (o.op === 'check') run('UPDATE shopping_items SET checked = ? WHERE id = ? AND list_id = ?', o.checked, o.id, params.id);
		else if (o.op === 'delete') run('DELETE FROM shopping_items WHERE id = ? AND list_id = ?', o.id, params.id);
		else if (o.op === 'aisle') {
			const aisle = o.aisle?.trim() || null;
			const item = get<{ food: string | null }>('SELECT food FROM shopping_items WHERE id = ? AND list_id = ?', o.id, params.id);
			if (o.remember && item?.food) setAisle(item.food, aisle ?? '');
			run('UPDATE shopping_items SET aisle = ? WHERE id = ? AND list_id = ?', aisle, o.id, params.id);
		} else if (o.op === 'removeRecipe') removeRecipeFromList(params.id, String(o.recipeId));
		else if (o.op === 'order') o.ids.slice(0, 1000).forEach((id, n) => run('UPDATE shopping_items SET position = ? WHERE id = ? AND list_id = ?', n, id, params.id));
	}
	if (ops.length) emit('shopping.updated', { list: params.id, changes: ops.length }, locals.user!.householdId);
	return json({ ok: true });
};

export const GET = ({ params, locals }) => {
	const list = get('SELECT id, name, created_at AS createdAt FROM shopping_lists WHERE id = ? AND household_id = ?', params.id, locals.user!.householdId);
	if (!list) throw error(404);
	return json({
		...list,
		items: all('SELECT id, checked, quantity, unit, food, note, aisle, position FROM shopping_items WHERE list_id = ? ORDER BY checked, aisle, position', params.id)
			.map((i) => ({ ...i, checked: !!i.checked })),
		recipes: listRecipeRefs(params.id).map(({ id, slug, name, scale }) => ({ id, slug, name, scale })),
		labelOrder: labelOrder(params.id)
	});
};
