import { error, json } from '@sveltejs/kit';
import { listVersion, ownList } from '$lib/server/shopping';

/** Asked every few seconds by an open list page, to notice what someone else in the shop has ticked off. */
export const GET = ({ params, locals }) => {
	if (!ownList(params.id, locals.user!.householdId)) throw error(404);
	return json({ version: listVersion(params.id) });
};
