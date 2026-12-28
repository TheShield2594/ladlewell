import { error, json } from '@sveltejs/kit';
import { applyListOps, labelOrder, listChanged, listItems, listRecipeRefs, ownList } from '$lib/server/shopping';
import { MAX_OPS, USER_HEADER } from '$lib/offline-queue';
import type { ListOp } from '$lib/types';

/** Batched item operations (see ListOp). The list page queues these while offline and replays them in order. */
export const POST = async ({ params, request, locals }) => {
	// Before anything else: a list the wrong person can't see isn't gone.
	const from = request.headers.get(USER_HEADER);
	if (from && from !== locals.user!.id) throw error(409, 'These changes were made by someone else');
	if (!ownList(params.id, locals.user!.householdId)) throw error(404);
	const ops = await request.json().catch(() => null);
	if (!Array.isArray(ops)) throw error(400, 'Send a JSON array of operations');
	// Refused whole rather than applied in part: whoever sent them would take the rest for saved.
	if (ops.length > MAX_OPS) throw error(413, `Send at most ${MAX_OPS} operations at a time`);
	const { gone } = applyListOps(params.id, ops as ListOp[], { remember: locals.user!.can.manage });
	listChanged(params.id, ops.length);
	return json({ ok: true, at: Date.now(), ...(gone.length ? { gone } : {}) });
};

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const GET = ({ params, locals }) => {
	const list = ownList(params.id, locals.user!.householdId);
	if (!list) throw error(404);
	return json({
		...list,
		items: listItems(params.id)
			// Open first, then by aisle as stored (no aisle first), then position: the order this API has always used.
			.sort((a, b) => a.checked - b.checked || cmp(a.aisle ?? '', b.aisle ?? '') || a.position - b.position)
			.map(({ id, checked, quantity, unit, food, note, aisle, position }) => ({ id, checked: !!checked, quantity, unit, food, note, aisle, position })),
		recipes: listRecipeRefs(params.id).map(({ id, slug, name, scale }) => ({ id, slug, name, scale })),
		labelOrder: labelOrder(params.id)
	});
};
