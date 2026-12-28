import { error, json } from '@sveltejs/kit';
import { pantryItems, pantryJson, removePantryItem, updatePantryItem } from '$lib/server/pantry';
import { dayField, nameField, numberField, readBody, textField } from '$lib/server/api-body';

const find = (householdId: string, id: string) => pantryItems(householdId).find((i) => i.id === id);

/** PUT {"quantity": 3}: change a pantry item. Fields you leave out keep their values; null clears one. */
export const PUT = async ({ params, request, locals }) => {
	const hid = locals.user!.householdId;
	const item = find(hid, params.id);
	if (!item) throw error(404);
	const b = await readBody(request);
	const amount = (k: string) => numberField(b, k, (n) => n >= 0, 'a number, 0 or more');
	const or = <T>(sent: T | undefined, was: T) => (sent === undefined ? was : sent);
	updatePantryItem(hid, params.id, {
		food: nameField(b, 'food') ?? item.food, quantity: or(amount('quantity'), item.quantity), unit: textField(b, 'unit') ?? item.unit,
		minimum_quantity: or(amount('minimumQuantity'), item.minimum_quantity), location: textField(b, 'location') ?? item.location,
		expires_on: or(dayField(b, 'expiresOn'), item.expires_on), note: textField(b, 'note') ?? item.note
	});
	return json(pantryJson(find(hid, params.id)!));
};
export const PATCH = PUT;

export const DELETE = ({ params, locals }) => {
	if (removePantryItem(locals.user!.householdId, params.id) === null) throw error(404);
	return new Response(null, { status: 204 });
};
