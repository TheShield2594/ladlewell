import { fail, redirect } from '@sveltejs/kit';
import { findLogin, lockedUntil, recordFailedSignIn, recordUnknownFailure, startSession, unknownLockedUntil, unlockUser, userCount, verifyPassword } from '$lib/server/auth';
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
		explore: siteSettings().publicExplore,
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
		const locked = (until: number) => {
			const n = Math.max(1, Math.ceil((until - Date.now()) / 60_000));
			const msg = n === 1
				? translate(locals.locale, 'Too many wrong passwords: this account is locked for {n} more minute. An admin can unlock it sooner.', { n })
				: translate(locals.locale, 'Too many wrong passwords: this account is locked for {n} more minutes. An admin can unlock it sooner.', { n });
			return fail(429, { email, error: msg });
		};
		// A locked account isn't even tried, so guessing gets nowhere. OIDC sign-in doesn't come through here.
		// Names without an account lock the same way, so a lock doesn't tell whether an account exists.
		const { lockoutAttempts: attempts, lockoutMinutes: minutes } = siteSettings();
		const policy = { attempts, minutes };
		// OIDC accounts don't sign in with this form, so they count like names without an account.
		const tracked = local && local.auth_provider !== 'oidc' ? local : null;
		const lock = attempts <= 0 ? null : tracked ? lockedUntil(tracked.id) : unknownLockedUntil(email);
		if (lock) return locked(lock);
		let directoryDown = false;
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
				directoryDown = true;
				if (!local || local.auth_provider === 'ldap') return fail(400, { email, error: translate(locals.locale, 'The directory server didn’t answer. Try again in a moment.') });
			}
		}
		if (!userId) {
			// A directory outage isn't a wrong password: directory accounts aren't counted then.
			if (!(directoryDown && tracked?.auth_provider === 'ldap')) {
				const until = tracked ? recordFailedSignIn(tracked.id, policy) : recordUnknownFailure(email, policy);
				if (until) return locked(until);
			}
			return fail(400, { email, error: translate(locals.locale, 'That user name or email and password don’t match.') });
		}
		unlockUser(userId);
		startSession(userId, cookies, url.protocol === 'https:');
		const next = url.searchParams.get('next');
		throw redirect(303, next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
	}
};
