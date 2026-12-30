import { isEmail } from '$lib/email';
import { fail, redirect } from '@sveltejs/kit';
import { MIN_PASSWORD } from '$lib/server/accounts';
import { createUser, usernameProblem, startSession, userCount } from '$lib/server/auth';
import { translate } from '$lib/i18n/core';

export const load = () => {
	if (userCount() > 0) throw redirect(303, '/login');
};

export const actions = {
	default: async ({ request, cookies, url, locals }) => {
		if (userCount() > 0) throw redirect(303, '/login');
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		const username = String(f.get('username') ?? '').trim();
		const password = String(f.get('password') ?? '');
		if (!name || !isEmail(email)) return fail(400, { name, email, username, error: translate(locals.locale, 'Add your name and a valid email.') });
		const bad = usernameProblem(username, locals.locale);
		if (bad) return fail(400, { name, email, username, error: bad });
		if (password.length < MIN_PASSWORD) return fail(400, { name, email, username, error: translate(locals.locale, 'Use at least 8 characters for the password.') });
		// Asked again: someone else may have finished while this form was on its way.
		if (userCount() > 0) throw redirect(303, '/login');
		const id = createUser(email, name, password, true, 'home', undefined, username);
		startSession(id, cookies, url.protocol === 'https:');
		throw redirect(303, '/import?welcome=1');
	}
};
