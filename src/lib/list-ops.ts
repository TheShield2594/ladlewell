import { parseIngredient } from './parse';
import type { ListOp } from './types';
import type { ListItem } from './server/shopping';

/** What someone typed for a row, as the page can read it by itself. The server's copy brings the records' names. */
function typed(text: string): Pick<ListItem, 'food' | 'quantity' | 'unit' | 'note'> {
	const p = parseIngredient(text);
	return p.food ? { food: p.food, quantity: p.quantity ?? null, unit: p.unit ?? null, note: p.note ?? null } : { food: text, quantity: null, unit: null, note: null };
}

/** A list as it will be once these ops are applied, so changes show before the server has them. The rows given aren't changed. */
export function withOps(listId: string, items: ListItem[], ops: ListOp[]): ListItem[] {
	let out = items.map((i) => ({ ...i }));
	const change = (id: string, patch: Partial<ListItem>) => {
		const i = out.find((x) => x.id === id);
		if (i) Object.assign(i, patch);
	};
	for (const o of ops) {
		if (o.op === 'add') {
			if (!out.some((i) => i.id === o.id)) out.push({ id: o.id, list_id: listId, checked: 0, ...typed(o.text), aisle: null, position: 9999, recipe_id: null, from_recipe: 0, recipe_name: null, recipe_slug: null });
		} else if (o.op === 'check') change(o.id, { checked: o.checked ? 1 : 0 });
		else if (o.op === 'delete') out = out.filter((i) => i.id !== o.id);
		else if (o.op === 'restore') {
			if (o.item && !out.some((i) => i.id === o.id)) out.push({ ...o.item });
		}
		// The food or unit may have changed, so its display details wait for the server's copy.
		else if (o.op === 'edit') change(o.id, { ...typed(o.text), meta: undefined });
		else if (o.op === 'aisle') change(o.id, { aisle: o.aisle });
		else if (o.op === 'order') o.ids.forEach((id, position) => change(id, { position }));
	}
	return out;
}
