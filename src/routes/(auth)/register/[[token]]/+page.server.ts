import { error, fail, redirect } from '@sveltejs/kit';
import { get, run } from '$lib/server/db';
import { createUser, startSession } from '$lib/server/auth';
import { siteSettings } from '$lib/server/settings';

function invite(token: string | undefined) {
	if (!token) return null;
	return get<{ token: string; is_admin: number; uses_left: number; expires_at: number; by: string | null; household_id: string }>(
		'SELECT i.*, u.name AS by FROM invites i LEFT JOIN users u ON u.id = i.created_by WHERE i.token = ? AND i.uses_left > 0 AND i.expires_at > ?',
		token, Date.now()
	) ?? null;
}

export const load = ({ params, locals }) => {
	if (locals.user) throw redirect(303, '/');
	const inv = invite(params.token);
	if (params.token && !inv) throw error(410, 'This invite link has expired or was already used.');
	if (!inv && !siteSettings().allowSignup) throw error(403, 'Sign-up is closed. Ask someone in your household for an invite link.');
	return { invitedBy: inv?.by ?? null, site: siteSettings().name };
};

export const actions = {
	default: async ({ request, params, cookies, url }) => {
		const inv = invite(params.token);
		if (!inv && !siteSettings().allowSignup) return fail(403, { name: '', email: '', error: 'Sign-up is closed.' });
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		const password = String(f.get('password') ?? '');
		if (!name || !email.includes('@')) return fail(400, { name, email, error: 'Add your name and a valid email.' });
		if (password.length < 8) return fail(400, { name, email, error: 'Use at least 8 characters for the password.' });
		if (get('SELECT 1 FROM users WHERE email = ?', email)) return fail(400, { name, email, error: 'That email already has an account. Sign in instead.' });
		const id = createUser(email, name, password, !!inv?.is_admin, inv?.household_id ?? 'home');
		if (inv) run('UPDATE invites SET uses_left = uses_left - 1 WHERE token = ?', inv.token);
		startSession(id, cookies, url.protocol === 'https:');
		throw redirect(303, '/');
	}
};
