import { fail, redirect } from '@sveltejs/kit';
import { get } from '$lib/server/db';
import { startSession, userCount, verifyPassword } from '$lib/server/auth';
import { siteSettings } from '$lib/server/settings';

export const load = ({ locals }) => {
	if (locals.user) throw redirect(303, '/');
	if (userCount() === 0) throw redirect(303, '/setup');
	return { allowSignup: siteSettings().allowSignup };
};

export const actions = {
	default: async ({ request, cookies, url }) => {
		const f = await request.formData();
		const email = String(f.get('email') ?? '').trim();
		const password = String(f.get('password') ?? '');
		const user = get<{ id: string; password_hash: string }>('SELECT id, password_hash FROM users WHERE email = ?', email);
		if (!user || !verifyPassword(password, user.password_hash)) return fail(400, { email, error: 'That email and password don’t match.' });
		startSession(user.id, cookies, url.protocol === 'https:');
		const next = url.searchParams.get('next');
		throw redirect(303, next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
	}
};
