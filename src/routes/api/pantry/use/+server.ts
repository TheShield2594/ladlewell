import { error, json } from '@sveltejs/kit';
import { usePantry } from '$lib/server/pantry';

/** POST [{"id": "<pantry item>", "quantity": 0.5}]: take amounts off pantry items (never below zero). */
export const POST = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	if (!Array.isArray(body)) throw error(400, 'Send a JSON array of {id, quantity}');
	return json({ updated: usePantry(locals.user!.householdId, body.slice(0, 500)) });
};
