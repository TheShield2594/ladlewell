import { error, json } from '@sveltejs/kit';
import { get, run } from '$lib/server/db';
import { parseIngredient } from '$lib/parse';
import { guessAisle } from '$lib/server/shopping';

/** Batched item operations. The client queues these while offline and replays them in order. */
type Op =
	| { op: 'add'; id: string; text: string }
	| { op: 'check'; id: string; checked: boolean }
	| { op: 'delete'; id: string }
	| { op: 'edit'; id: string; text: string };

export const POST = async ({ params, request }) => {
	if (!get('SELECT 1 FROM shopping_lists WHERE id = ?', params.id)) throw error(404);
	const ops: Op[] = await request.json();
	for (const o of ops.slice(0, 500)) {
		if (o.op === 'add' || o.op === 'edit') {
			const p = parseIngredient(o.text);
			const food = p.food ?? p.note ?? o.text.trim();
			if (!food) continue;
			if (o.op === 'add') {
				if (get('SELECT 1 FROM shopping_items WHERE id = ?', o.id)) continue; // replayed
				const pos = (get<{ p: number }>('SELECT coalesce(max(position),0)+1 AS p FROM shopping_items WHERE list_id = ?', params.id)?.p ?? 0);
				run('INSERT INTO shopping_items (id, list_id, position, quantity, unit, food, note, aisle) VALUES (?,?,?,?,?,?,?,?)',
					o.id, params.id, pos, p.food ? p.quantity : null, p.food ? p.unit : null, food, p.food ? p.note : null, guessAisle(food));
			} else {
				run('UPDATE shopping_items SET quantity = ?, unit = ?, food = ?, note = ? WHERE id = ? AND list_id = ?',
					p.food ? p.quantity : null, p.food ? p.unit : null, food, p.food ? p.note : null, o.id, params.id);
			}
		} else if (o.op === 'check') run('UPDATE shopping_items SET checked = ? WHERE id = ? AND list_id = ?', o.checked, o.id, params.id);
		else if (o.op === 'delete') run('DELETE FROM shopping_items WHERE id = ? AND list_id = ?', o.id, params.id);
	}
	return json({ ok: true });
};
