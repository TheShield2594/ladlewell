import { isEmail } from '$lib/email';
import { fail, redirect } from '@sveltejs/kit';
import { MIN_PASSWORD } from '$lib/server/accounts';
import { createUser, usernameProblem, startSession, userCount } from '$lib/server/auth';
import { announceSetupCode, forgetSetupCode, setupCodeIs } from '$lib/server/setup-code';
import { translate } from '$lib/i18n/core';

export const load = () => {
	if (userCount() > 0) throw redirect(303, '/login');
	announceSetupCode();
};

export const actions = {
	default: async ({ request, cookies, url, locals }) => {
		if (userCount() > 0) throw redirect(303, '/login');
		const f = await request.formData();
		// Asked again: someone else may have finished while this form was on its way.
		if (userCount() > 0) throw redirect(303, '/login');
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		const username = String(f.get('username') ?? '').trim();
		const password = String(f.get('password') ?? '');
		const code = String(f.get('code') ?? '').trim().slice(0, 100);
		if (!setupCodeIs(code)) return fail(400, { code, name, email, username, error: translate(locals.locale, 'That isn’t the setup code. The newest one is in the server’s log.') });
		if (!name || !isEmail(email)) return fail(400, { code, name, email, username, error: translate(locals.locale, 'Add your name and a valid email.') });
		const bad = usernameProblem(username, locals.locale);
		if (bad) return fail(400, { code, name, email, username, error: bad });
		if (password.length < MIN_PASSWORD) return fail(400, { code, name, email, username, error: translate(locals.locale, 'Use at least 8 characters for the password.') });
		const id = createUser(email, name, password, true, 'home', undefined, username);
		forgetSetupCode();
		startSession(id, cookies, url.protocol === 'https:');
		throw redirect(303, '/import?welcome=1');
	}
};
