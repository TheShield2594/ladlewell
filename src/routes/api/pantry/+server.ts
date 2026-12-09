import { error, json } from '@sveltejs/kit';
import { all, run, uid } from '$lib/server/db';

export const GET = () =>
	json(all('SELECT id, food, quantity, unit, minimum_quantity AS minimumQuantity, location, expires_on AS expiresOn, note FROM pantry_items ORDER BY food COLLATE NOCASE'));

/** POST {"food": "rice", "quantity": 2, "unit": "kg", "location": "Cupboard", "expiresOn": "2027-01-01"} */
export const POST = async ({ request }) => {
	const b = await request.json().catch(() => ({}));
	if (!b.food) throw error(400, 'food is required');
	const id = uid();
	run('INSERT INTO pantry_items (id, food, quantity, unit, minimum_quantity, location, expires_on, note) VALUES (?,?,?,?,?,?,?,?)',
		id, String(b.food), b.quantity ?? null, b.unit ?? null, b.minimumQuantity ?? null, b.location ?? null, b.expiresOn ?? null, b.note ?? null);
	return json({ id }, { status: 201 });
};
