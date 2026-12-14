import { error, fail, redirect } from '@sveltejs/kit';
import { completeReset, MIN_PASSWORD, openReset } from '$lib/server/accounts';
import { startSession } from '$lib/server/auth';
import { translate } from '$lib/i18n/core';
import { startChallenge, twoFactorEnabled } from '$lib/server/two-factor';

export const load = ({ params, locals }) => {
	const r = openReset(params.token);
	if (!r) throw error(410, translate(locals.locale, 'This reset link has expired or was already used. Ask an admin for a new one.'));
	return { name: r.name };
};

export const actions = {
	default: async ({ request, params, cookies, url, locals }) => {
		const password = String((await request.formData()).get('password') ?? '');
		if (!openReset(params.token)) return fail(410, { error: translate(locals.locale, 'This link has expired.') });
		if (password.length < MIN_PASSWORD) return fail(400, { error: translate(locals.locale, 'Use at least 8 characters.') });
		const userId = completeReset(params.token, password);
		if (!userId) return fail(410, { error: translate(locals.locale, 'This link has expired.') });
		// A reset link proves the email, not the phone: with two-step sign-in on, the code is still asked.
		if (twoFactorEnabled(userId)) {
			startChallenge(userId, cookies, url.protocol === 'https:', '/');
			throw redirect(303, '/login');
		}
		startSession(userId, cookies, url.protocol === 'https:');
		throw redirect(303, '/');
	}
};
