import { fail, redirect } from '@sveltejs/kit';
import { createList, deleteList, lists } from '$lib/server/shopping';

export const load = ({ locals }) => ({ lists: lists(locals.user!.householdId) });

export const actions = {
	create: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400);
		const id = createList(locals.user!.householdId, name);
		throw redirect(303, `/lists/${id}`);
	},
	delete: async ({ request, locals }) => {
		deleteList(String((await request.formData()).get('id')), locals.user!.householdId);
	}
};
