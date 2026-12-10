import { error, fail, redirect } from '@sveltejs/kit';
import { get, run } from '$lib/server/db';
import { createUser, usernameProblem, startSession } from '$lib/server/auth';
import { siteSettings } from '$lib/server/settings';
import { translate } from '$lib/i18n/core';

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
	if (params.token && !inv) throw error(410, translate(locals.locale, 'This invite link has expired or was already used.'));
	if (!inv && !siteSettings().allowSignup) throw error(403, translate(locals.locale, 'Sign-up is closed. Ask someone in your household for an invite link.'));
	return { invitedBy: inv?.by ?? null, site: siteSettings().name };
};

export const actions = {
	default: async ({ request, params, cookies, url, locals }) => {
		const inv = invite(params.token);
		if (!inv && !siteSettings().allowSignup) return fail(403, { name: '', email: '', username: '', error: translate(locals.locale, 'Sign-up is closed.') });
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		const username = String(f.get('username') ?? '').trim();
		const password = String(f.get('password') ?? '');
		if (!name || !email.includes('@')) return fail(400, { name, email, username, error: translate(locals.locale, 'Add your name and a valid email.') });
		const bad = usernameProblem(username, locals.locale);
		if (bad) return fail(400, { name, email, username, error: bad });
		if (password.length < 8) return fail(400, { name, email, username, error: translate(locals.locale, 'Use at least 8 characters for the password.') });
		if (get('SELECT 1 FROM users WHERE email = ?', email)) return fail(400, { name, email, username, error: translate(locals.locale, 'That email already has an account. Sign in instead.') });
		const id = createUser(email, name, password, !!inv?.is_admin, inv?.household_id ?? 'home', undefined, username);
		if (inv) run('UPDATE invites SET uses_left = uses_left - 1 WHERE token = ?', inv.token);
		startSession(id, cookies, url.protocol === 'https:');
		throw redirect(303, '/');
	}
};
