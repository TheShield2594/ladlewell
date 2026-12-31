import { limiter } from '$lib/server/limiter';
import { isEmail } from '$lib/email';
import { error, fail, redirect } from '@sveltejs/kit';
import { emailTaken, MIN_PASSWORD, openInvite, register } from '$lib/server/accounts';
import { usernameProblem, startSession } from '$lib/server/auth';
import { siteSettings } from '$lib/server/settings';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	if (locals.user) throw redirect(303, '/');
	const inv = openInvite(params.token);
	if (params.token && !inv) throw error(410, translate(locals.locale, 'This invite link has expired or was already used.'));
	if (!inv && !siteSettings().allowSignup) throw error(403, translate(locals.locale, 'Sign-up is closed. Ask someone in your household for an invite link.'));
	return { invitedBy: inv?.by ?? null, site: siteSettings().name };
};

const signUps = limiter(20, 60);

export const actions = {
	default: async ({ request, params, cookies, url, locals, getClientAddress }) => {
		const f = await request.formData();
		const inv = openInvite(params.token);
		if (!inv && !siteSettings().allowSignup) return fail(403, { name: '', email: '', username: '', error: translate(locals.locale, 'Sign-up is closed.') });
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		const username = String(f.get('username') ?? '').trim();
		const password = String(f.get('password') ?? '');
		if (!name || !isEmail(email)) return fail(400, { name, email, username, error: translate(locals.locale, 'Add your name and a valid email.') });
		const bad = usernameProblem(username, locals.locale);
		if (bad) return fail(400, { name, email, username, error: bad });
		if (password.length < MIN_PASSWORD) return fail(400, { name, email, username, error: translate(locals.locale, 'Use at least 8 characters for the password.') });
		// Without an invite anyone may try: a few accounts, or emails that turn out to have one, per address.
		if (!inv && !signUps.take(getClientAddress())) return fail(429, { name, email, username, error: translate(locals.locale, 'Too many tries. Try again later.') });
		if (emailTaken(email)) return fail(400, { name, email, username, error: translate(locals.locale, 'That email already has an account. Sign in instead.') });
		const id = register({ email, name, password, username }, inv?.token);
		if (!id) return fail(410, { name, email, username, error: translate(locals.locale, 'This invite link has expired or was already used.') });
		startSession(id, cookies, url.protocol === 'https:');
		throw redirect(303, '/');
	}
};
