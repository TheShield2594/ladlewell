import { fail, redirect } from '@sveltejs/kit';
import { createUser, startSession, userCount } from '$lib/server/auth';

export const load = () => {
	if (userCount() > 0) throw redirect(303, '/login');
};

export const actions = {
	default: async ({ request, cookies, url }) => {
		if (userCount() > 0) throw redirect(303, '/login');
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		const password = String(f.get('password') ?? '');
		if (!name || !email.includes('@')) return fail(400, { name, email, error: 'Add your name and a valid email.' });
		if (password.length < 8) return fail(400, { name, email, error: 'Use at least 8 characters for the password.' });
		const id = createUser(email, name, password, true);
		startSession(id, cookies, url.protocol === 'https:');
		throw redirect(303, '/import?welcome=1');
	}
};
