import { safeNext } from '$lib/server/next';
import { fail, redirect, type Cookies } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { findLogin, forgetNameFailures, hashPassword, recordNameFailure, startSession, nameLockedUntil, unlockUser, userCount, verifyPassword } from '$lib/server/auth';
import { isKnownDevice, recordSignInFailure, rememberDevice, signInLockedUntil } from '$lib/server/known-devices';
import { oneAtATime } from '$lib/server/limiter';
import { takeSignInError } from '$lib/server/sign-in-error';
import { localPasswordAllowed } from '$lib/server/sign-in-ways';
import { siteSettings } from '$lib/server/settings';
import { accountFor, ldapConfig, ldapSignIn, oidcConfig, SignInRefused } from '$lib/server/sso';
import { resetMailReady } from '$lib/server/mail';
import { translate } from '$lib/i18n/core';
import { checkSecondStep, endChallenge, hasChallenge, startChallenge, takeChallengeAttempt, twoFactorEnabled } from '$lib/server/two-factor';

export const load = ({ locals, url, cookies }) => {
	if (locals.user) throw redirect(303, '/');
	if (url.searchParams.has('restart')) endChallenge(cookies);
	const oidc = oidcConfig();
	const error = takeSignInError(cookies);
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
		canReset: resetMailReady(),
		error,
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
		const known = findLogin(email);
		// One try at a time per account, so tries sent together can't all pass the check before the first is counted.
		return oneAtATime(known?.id ?? email.toLowerCase(), () => firstStep({ email, password, cookies, url, locals }));
	}
};

/** Something to check a password against when there's none, so the answer takes as long as for a real account. */
let noAccount = '';

/** The user name or email and password. */
async function firstStep({ email, password, cookies, url, locals }: { email: string; password: string; cookies: Cookies; url: URL; locals: App.Locals }) {
	const local = findLogin(email);
	const locked = (until: number) => {
		const n = Math.max(1, Math.ceil((until - Date.now()) / 60_000));
		const msg = n === 1
			? translate(locals.locale, 'Too many wrong passwords: this account is locked for {n} more minute. An admin can unlock it sooner.', { n })
			: translate(locals.locale, 'Too many wrong passwords: this account is locked for {n} more minutes. An admin can unlock it sooner.', { n });
		return fail(429, { email, error: msg });
	};
	const { lockoutAttempts: attempts, lockoutMinutes: minutes } = siteSettings();
	const policy = { attempts, minutes };
	const ldap = ldapConfig();
	// An account of a provider that is set up signs in there: a password from before doesn't count here.
	const here = local && localPasswordAllowed(local) ? local : null;
	// Accounts this form can't open count like names without an account.
	const tracked = here || (local?.auth_provider === 'ldap' ? local : null);
	// A browser the person used before has a count of its own, and may know of it. Everyone else is told only of the
	// name they typed, which counts the same with an account or without. With a directory the name counts for all:
	// anyone here may have picked another person's name in it.
	const known = !!tracked && isKnownDevice(cookies, tracked.id);
	const countsName = !known || !!ldap;
	const accountLock = attempts > 0 && tracked ? signInLockedUntil(cookies, tracked.id) : null;
	// A locked name isn't even tried, so guessing gets nowhere. OIDC sign-in doesn't come through here.
	const lock = attempts <= 0 ? null : ((known ? accountLock : null) ?? (countsName ? nameLockedUntil(email) : null));
	if (lock) return locked(lock);
	// Locked by guesses under its other name: no password is right now, and saying why would tell the two belong together.
	const refused = !known && !!accountLock;
	const miss = () => {
		const until = tracked ? recordSignInFailure(cookies, tracked.id, policy) : null;
		return (countsName ? recordNameFailure(email, policy) : null) ?? (known ? until : null);
	};
	const hash = here && here.password_hash !== '!' ? here.password_hash : '';
	const right = verifyPassword(password, hash || (noAccount ||= hashPassword(randomUUID())));
	let userId = hash && right && !refused ? here!.id : null;
	if (!userId && ldap) {
		try {
			const who = await ldapSignIn(ldap, email, password);
			// LDAP accounts are made on first sign-in, as in Mealie.
			if (who && !refused) {
				userId = accountFor(who, true);
				forgetNameFailures(email);
			}
		} catch (e) {
			if (e instanceof SignInRefused) return fail(400, { email, error: e.message });
			console.error('ldap:', (e as Error).message);
			// A directory outage isn't a wrong password, unless one kept here was wrong.
			if (hash) miss();
			if (!local || local.auth_provider === 'ldap') return fail(400, { email, error: translate(locals.locale, 'The directory server didn’t answer. Try again in a moment.') });
			return fail(400, { email, error: translate(locals.locale, 'That user name or email and password don’t match.') });
		}
	}
	if (!userId) {
		const until = miss();
		if (until) return locked(until);
		return fail(400, { email, error: translate(locals.locale, 'That user name or email and password don’t match.') });
	}
	const next = url.searchParams.get('next');
	// Right password: with two-step sign-in, a code is still needed, and the failed-attempt count stays until it comes.
	if (twoFactorEnabled(userId)) {
		startChallenge(userId, cookies, url.protocol === 'https:', next);
		return { codeStep: true };
	}
	unlockUser(userId);
	if (!known && !ldap) forgetNameFailures(email);
	rememberDevice(cookies, userId, url.protocol === 'https:');
	startSession(userId, cookies, url.protocol === 'https:');
	throw redirect(303, safeNext(next));
}

/** The code after a right password. Wrong codes count toward the account's lockout like wrong passwords. */
function secondStep(code: string, cookies: Cookies, url: URL, locals: App.Locals) {
	const t = (k: string, p?: Record<string, string | number>) => translate(locals.locale, k, p);
	const c = takeChallengeAttempt(cookies);
	if (!c) return fail(400, { error: t('That took too long, or too many codes were wrong. Sign in again.') });
	const site = siteSettings();
	// A code is short enough to guess, so tries at it are limited even where wrong passwords aren't.
	const policy = site.lockoutAttempts > 0 ? { attempts: site.lockoutAttempts, minutes: site.lockoutMinutes } : { attempts: 10, minutes: 15 };
	const lock = signInLockedUntil(cookies, c.userId);
	if (lock) {
		endChallenge(cookies);
		return fail(429, { error: t('Too many wrong codes: this account is locked for now. An admin can unlock it sooner.') });
	}
	if (!checkSecondStep(c.userId, code)) {
		if (recordSignInFailure(cookies, c.userId, policy)) {
			endChallenge(cookies);
			return fail(429, { error: t('Too many wrong codes: this account is locked for now. An admin can unlock it sooner.') });
		}
		return fail(400, { codeStep: true, error: t('That code isn’t right. Try the newest one from your app.') });
	}
	endChallenge(cookies);
	unlockUser(c.userId);
	rememberDevice(cookies, c.userId, url.protocol === 'https:');
	startSession(c.userId, cookies, url.protocol === 'https:');
	throw redirect(303, safeNext(c.next));
}
