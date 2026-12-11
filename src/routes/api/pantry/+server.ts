import { error, json } from '@sveltejs/kit';
import { addPantryItem, pantryItems } from '$lib/server/pantry';

const nocase = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const GET = ({ locals }) =>
	json(
		pantryItems(locals.user!.householdId)
			// By food, ASCII case ignored, as SQLite's NOCASE sorted it.
			.sort((a, b) => cmp(nocase(a.food), nocase(b.food)))
			.map((i) => ({ id: i.id, food: i.food, quantity: i.quantity, unit: i.unit, minimumQuantity: i.minimum_quantity, location: i.location, expiresOn: i.expires_on, note: i.note }))
	);

/** POST {"food": "rice", "quantity": 2, "unit": "kg", "location": "Cupboard", "expiresOn": "2027-01-01"} */
export const POST = async ({ request, locals }) => {
	const b = await request.json().catch(() => ({}));
	if (!b.food || !String(b.food).trim()) throw error(400, 'food is required');
	const id = addPantryItem(locals.user!.householdId, {
		food: String(b.food), quantity: b.quantity ?? null, unit: b.unit ?? null, minimum_quantity: b.minimumQuantity ?? null,
		location: b.location ?? null, expires_on: b.expiresOn ?? null, note: b.note ?? null
	});
	return json({ id }, { status: 201 });
};
