import { safeNext } from '$lib/server/next';
import { fail, redirect, type Cookies } from '@sveltejs/kit';
import { findLogin, lockedUntil, recordFailedSignIn, recordUnknownFailure, startSession, unknownLockedUntil, unlockUser, userCount, verifyPassword } from '$lib/server/auth';
import { siteSettings } from '$lib/server/settings';
import { accountFor, ldapConfig, ldapSignIn, oidcConfig, SignInRefused } from '$lib/server/sso';
import { mailReady } from '$lib/server/mail';
import { translate } from '$lib/i18n/core';
import { checkSecondStep, endChallenge, hasChallenge, startChallenge, takeChallengeAttempt, twoFactorEnabled } from '$lib/server/two-factor';

export const load = ({ locals, url, cookies }) => {
	if (locals.user) throw redirect(303, '/');
	if (url.searchParams.has('restart')) endChallenge(cookies);
	const oidc = oidcConfig();
	const error = url.searchParams.get('error');
	// Someone half signed in (a right password, or a password reset) still has their code to give here.
	if (oidc?.autoRedirect && !url.searchParams.has('direct') && !error && !hasChallenge(cookies)) {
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
		firstRun: userCount() === 0,
		// Right password, code still to come (also after a password reset).
		codeStep: hasChallenge(cookies)
	};
};

export const actions = {
	default: async ({ request, cookies, url, locals }) => {
		const f = await request.formData();
		// The second step posts the same form action with a code (named actions can't sit beside a default one).
		if (f.has('code')) return secondStep(String(f.get('code')), cookies, url, locals);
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
		const next = url.searchParams.get('next');
		// Right password: with two-step sign-in, a code is still needed, and the failed-attempt count stays until it comes.
		if (twoFactorEnabled(userId)) {
			startChallenge(userId, cookies, url.protocol === 'https:', next);
			return { codeStep: true };
		}
		unlockUser(userId);
		startSession(userId, cookies, url.protocol === 'https:');
		throw redirect(303, safeNext(next));
	}
};

/** The code after a right password. Wrong codes count toward the account's lockout like wrong passwords. */
function secondStep(code: string, cookies: Cookies, url: URL, locals: App.Locals) {
	const t = (k: string, p?: Record<string, string | number>) => translate(locals.locale, k, p);
	const c = takeChallengeAttempt(cookies);
	if (!c) return fail(400, { error: t('That took too long, or too many codes were wrong. Sign in again.') });
	const { lockoutAttempts: attempts, lockoutMinutes: minutes } = siteSettings();
	const lock = attempts > 0 ? lockedUntil(c.userId) : null;
	if (lock) {
		endChallenge(cookies);
		return fail(429, { error: t('Too many wrong codes: this account is locked for now. An admin can unlock it sooner.') });
	}
	if (!checkSecondStep(c.userId, code)) {
		if (attempts > 0 && recordFailedSignIn(c.userId, { attempts, minutes })) {
			endChallenge(cookies);
			return fail(429, { error: t('Too many wrong codes: this account is locked for now. An admin can unlock it sooner.') });
		}
		return fail(400, { codeStep: true, error: t('That code isn’t right. Try the newest one from your app.') });
	}
	endChallenge(cookies);
	unlockUser(c.userId);
	startSession(c.userId, cookies, url.protocol === 'https:');
	throw redirect(303, safeNext(c.next));
}
