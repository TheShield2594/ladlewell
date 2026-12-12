import { error, json } from '@sveltejs/kit';
import { usePantry } from '$lib/server/pantry';

/** POST [{"id": "<pantry item>", "quantity": 0.5}]: take amounts off pantry items (never below zero). */
export const POST = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	if (!Array.isArray(body)) throw error(400, 'Send a JSON array of {id, quantity}');
	if (body.length > 500) throw error(400, 'Send at most 500 items at a time');
	const ok = (u: unknown): u is { id: string; quantity: number } =>
		!!u && typeof u === 'object' && typeof (u as { id?: unknown }).id === 'string' && typeof (u as { quantity?: unknown }).quantity === 'number' &&
		Number.isFinite((u as { quantity: number }).quantity);
	const bad = body.findIndex((u) => !ok(u));
	if (bad >= 0) throw error(400, `Item ${bad} needs a string id and a numeric quantity`);
	return json({ updated: usePantry(locals.user!.householdId, body) });
};
