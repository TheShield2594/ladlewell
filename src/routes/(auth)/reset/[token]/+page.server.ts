import { error, fail, redirect } from '@sveltejs/kit';
import { get, run } from '$lib/server/db';
import { hashPassword, startSession, unlockUser } from '$lib/server/auth';
import { translate } from '$lib/i18n/core';

const find = (token: string) =>
	get<{ user_id: string; name: string }>(
		'SELECT p.user_id, u.name FROM password_resets p JOIN users u ON u.id = p.user_id WHERE p.token = ? AND p.expires_at > ?', token, Date.now()
	);

export const load = ({ params, locals }) => {
	const r = find(params.token);
	if (!r) throw error(410, translate(locals.locale, 'This reset link has expired or was already used. Ask an admin for a new one.'));
	return { name: r.name };
};

export const actions = {
	default: async ({ request, params, cookies, url, locals }) => {
		const r = find(params.token);
		if (!r) return fail(410, { error: translate(locals.locale, 'This link has expired.') });
		const password = String((await request.formData()).get('password') ?? '');
		if (password.length < 8) return fail(400, { error: translate(locals.locale, 'Use at least 8 characters.') });
		run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), r.user_id);
		run('DELETE FROM password_resets WHERE user_id = ?', r.user_id);
		unlockUser(r.user_id);
		run('DELETE FROM sessions WHERE user_id = ?', r.user_id);
		startSession(r.user_id, cookies, url.protocol === 'https:');
		throw redirect(303, '/');
	}
};
