import { fail, redirect } from '@sveltejs/kit';
import { findLogin, startSession, userCount, verifyPassword } from '$lib/server/auth';
import { siteSettings } from '$lib/server/settings';
import { accountFor, ldapConfig, ldapSignIn, oidcConfig, SignInRefused } from '$lib/server/sso';
import { mailReady } from '$lib/server/mail';
import { translate } from '$lib/i18n/core';

export const load = ({ locals, url }) => {
	if (locals.user) throw redirect(303, '/');
	const oidc = oidcConfig();
	const error = url.searchParams.get('error');
	if (oidc?.autoRedirect && !url.searchParams.has('direct') && !error) {
		const next = url.searchParams.get('next');
		throw redirect(303, `/auth/oidc${next ? `?next=${encodeURIComponent(next)}` : ''}`);
	}
	if (userCount() === 0 && !oidc && !ldapConfig()) throw redirect(303, '/setup');
	return {
		allowSignup: siteSettings().allowSignup,
		oidc: oidc ? { name: oidc.providerName } : null,
		ldap: !!ldapConfig(),
		canReset: mailReady(),
		error: error?.slice(0, 300) ?? null,
		firstRun: userCount() === 0
	};
};

export const actions = {
	default: async ({ request, cookies, url, locals }) => {
		const f = await request.formData();
		const email = String(f.get('email') ?? '').trim();
		const password = String(f.get('password') ?? '');
		const local = findLogin(email);
		let userId = local && verifyPassword(password, local.password_hash) ? local.id : null;
		const ldap = ldapConfig();
		if (!userId && ldap) {
			try {
				const who = await ldapSignIn(ldap, email, password);
				// LDAP accounts are made on first sign-in, as in Mealie.
				if (who) userId = accountFor(who, true);
			} catch (e) {
				if (e instanceof SignInRefused) return fail(400, { email, error: e.message });
				console.error('ldap:', (e as Error).message);
				if (!local) return fail(400, { email, error: translate(locals.locale, 'The directory server didn’t answer. Try again in a moment.') });
			}
		}
		if (!userId) return fail(400, { email, error: translate(locals.locale, 'That user name or email and password don’t match.') });
		startSession(userId, cookies, url.protocol === 'https:');
		const next = url.searchParams.get('next');
		throw redirect(303, next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
	}
};
