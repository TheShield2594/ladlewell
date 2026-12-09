import { fail, redirect } from '@sveltejs/kit';
import { run, uid } from '$lib/server/db';
import { lists } from '$lib/server/shopping';

export const load = () => {
	const all = lists();
	return { lists: all };
};

export const actions = {
	create: async ({ request }) => {
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400);
		const id = uid();
		run('INSERT INTO shopping_lists (id, name) VALUES (?, ?)', id, name);
		throw redirect(303, `/lists/${id}`);
	},
	delete: async ({ request }) => {
		run('DELETE FROM shopping_lists WHERE id = ?', String((await request.formData()).get('id')));
	}
};
