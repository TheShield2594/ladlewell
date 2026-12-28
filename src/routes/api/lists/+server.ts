import { error, json } from '@sveltejs/kit';
import { createList, lists } from '$lib/server/shopping';
import { nameField, readBody } from '$lib/server/api-body';

export const GET = ({ locals }) => json(lists(locals.user!.householdId));

/** POST {"name": "Party"} */
export const POST = async ({ request, locals }) => {
	const name = nameField(await readBody(request), 'name');
	if (!name) throw error(400, 'name is required');
	return json({ id: createList(locals.user!.householdId, name), name }, { status: 201 });
};
