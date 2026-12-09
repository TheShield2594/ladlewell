import { fail, redirect } from '@sveltejs/kit';
import { run, uid } from '$lib/server/db';
import { lists } from '$lib/server/shopping';

export const load = ({ locals }) => {
	const all = lists(locals.user!.householdId);
	return { lists: all };
};

export const actions = {
	create: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400);
		const id = uid();
		run('INSERT INTO shopping_lists (id, name, household_id) VALUES (?, ?, ?)', id, name, locals.user!.householdId);
		throw redirect(303, `/lists/${id}`);
	},
	delete: async ({ request, locals }) => {
		run('DELETE FROM shopping_lists WHERE id = ? AND household_id = ?', String((await request.formData()).get('id')), locals.user!.householdId);
	}
};
