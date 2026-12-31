import { createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { renderSVG } from 'uqr';
import { get, run } from './db';
import { newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUrl, verifyTotp } from './totp';

/**
 * Two-step sign-in: after the right password, people who turned it on also give a code from their
 * authenticator app, or one of their recovery codes. Only the password form asks: OpenID Connect and a
 * sign-in proxy have their own second steps, and API tokens are their own credential.
 */

export const CHALLENGE_COOKIE = 'ladlewell_2fa';
const CHALLENGE_MINUTES = 10;
const CHALLENGE_ATTEMPTS = 5;

const hash = (code: string) => createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
const codesOf = (userId: string): string[] => JSON.parse(get<{ c: string }>('SELECT recovery_codes AS c FROM users WHERE id = ?', userId)?.c ?? '[]');

export function twoFactorEnabled(userId: string): boolean {
	return !!get('SELECT 1 FROM users WHERE id = ? AND totp_secret IS NOT NULL', userId);
}

/** Whether it's on, and how many recovery codes are left. */
export function twoFactorStatus(userId: string) {
	return { enabled: twoFactorEnabled(userId), codesLeft: codesOf(userId).length };
}

/** Start setting it up: a fresh secret, kept aside until a code from the app confirms it, with its link and QR code. */
export function beginTwoFactor(userId: string, account: string, issuer: string) {
	if (twoFactorEnabled(userId)) return null;
	const secret = newTotpSecret();
	run('UPDATE users SET totp_pending = ? WHERE id = ?', secret, userId);
	return setupFor(secret, account, issuer);
}

/** The secret being set up, again (after a wrong code), or null when there's none. */
export function pendingTwoFactor(userId: string, account: string, issuer: string) {
	const secret = get<{ s: string | null }>('SELECT totp_pending AS s FROM users WHERE id = ?', userId)?.s;
	return secret ? setupFor(secret, account, issuer) : null;
}

function setupFor(secret: string, account: string, issuer: string) {
	const url = otpauthUrl(secret, account, issuer);
	return { secret, url, qr: renderSVG(url, { border: 1 }) };
}

/** Finish setting it up with a code from the app. Returns the recovery codes (shown once), or null when the code is wrong. `secret` is the one the page showed: only who saw it sets it up. */
export function confirmTwoFactor(userId: string, code: string, now = Date.now(), secret?: string): string[] | null {
	// Replacing a factor that's on isn't setting one up: it has to be turned off first, which takes a code.
	if (twoFactorEnabled(userId)) return null;
	const pending = get<{ s: string | null }>('SELECT totp_pending AS s FROM users WHERE id = ?', userId)?.s;
	if (!pending || (secret !== undefined && secret !== pending)) return null;
	const step = verifyTotp(pending, code, { now });
	if (step === null) return null;
	const codes = newRecoveryCodes();
	run('UPDATE users SET totp_secret = ?, totp_pending = NULL, totp_last_step = ?, recovery_codes = ? WHERE id = ?', pending, step, JSON.stringify(codes.map(hash)), userId);
	return codes;
}

/** Turn it off (by the person themselves after a code, or by an admin for someone who lost their phone and codes). */
export function disableTwoFactor(userId: string) {
	run("UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL, recovery_codes = '[]' WHERE id = ?", userId);
	run('DELETE FROM signin_challenges WHERE user_id = ?', userId);
}

/** New recovery codes; the old ones stop working. */
export function renewRecoveryCodes(userId: string): string[] {
	const codes = newRecoveryCodes();
	run('UPDATE users SET recovery_codes = ? WHERE id = ?', JSON.stringify(codes.map(hash)), userId);
	return codes;
}

/**
 * Check a second-step code: an app code (each can be used once) or a recovery code (used up).
 * Returns which kind matched, or null.
 */
export function checkSecondStep(userId: string, typed: string, now = Date.now()): 'app' | 'recovery' | null {
	const u = get<{ secret: string | null; last: number | null }>('SELECT totp_secret AS secret, totp_last_step AS last FROM users WHERE id = ?', userId);
	if (!u?.secret) return null;
	const step = verifyTotp(u.secret, typed, { now, after: u.last });
	if (step !== null) {
		run('UPDATE users SET totp_last_step = ? WHERE id = ?', step, userId);
		return 'app';
	}
	const codes = codesOf(userId);
	const h = hash(typed);
	if (normalizeRecoveryCode(typed).length >= 8 && codes.includes(h)) {
		run('UPDATE users SET recovery_codes = ? WHERE id = ?', JSON.stringify(codes.filter((c) => c !== h)), userId);
		return 'recovery';
	}
	return null;
}

/** Half sign-ins made with a password that has since changed don't count any more. */
export const endChallengesOf = (userId: string) => run('DELETE FROM signin_challenges WHERE user_id = ?', userId);

/* Codes typed in Settings (to turn it off or get new recovery codes) are limited like the sign-in step:
   a few wrong ones in a row and that person has to wait. Kept in memory: a restart only forgives early. */
const SETTINGS_TRIES = 5;
const SETTINGS_WAIT_MINUTES = 15;
const settingsMisses = new Map<string, { n: number; until: number }>();

/** Minutes left to wait before the next code may be tried in Settings, or 0. */
export function settingsCodeWait(userId: string, now = Date.now()): number {
	const m = settingsMisses.get(userId);
	return m && m.until > now ? Math.ceil((m.until - now) / 60_000) : 0;
}

/** Check a code typed in Settings, counting wrong ones. Null while the person has to wait. */
export function checkSettingsCode(userId: string, typed: string, now = Date.now()): 'app' | 'recovery' | null {
	if (settingsCodeWait(userId, now)) return null;
	const ok = checkSecondStep(userId, typed, now);
	if (ok) {
		settingsMisses.delete(userId);
		return ok;
	}
	const m = settingsMisses.get(userId);
	const n = (m && m.until <= now && m.until ? 0 : (m?.n ?? 0)) + 1;
	settingsMisses.set(userId, n >= SETTINGS_TRIES ? { n: 0, until: now + SETTINGS_WAIT_MINUTES * 60_000 } : { n, until: 0 });
	return null;
}

/** After a right password: remember who is half signed in, in a short-lived cookie, and where they were going. */
export function startChallenge(userId: string, cookies: Cookies, secure: boolean, next: string | null) {
	const token = randomBytes(32).toString('base64url');
	run('DELETE FROM signin_challenges WHERE expires_at < ?', Date.now());
	run('INSERT INTO signin_challenges (token, user_id, next, expires_at) VALUES (?, ?, ?, ?)', token, userId, next, Date.now() + CHALLENGE_MINUTES * 60_000);
	cookies.set(CHALLENGE_COOKIE, token, { path: '/login', httpOnly: true, sameSite: 'lax', secure, maxAge: CHALLENGE_MINUTES * 60 });
}

/** The person a challenge cookie belongs to, counting this try; null once it expired or ran out of tries. */
export function takeChallengeAttempt(cookies: Cookies): { userId: string; next: string | null } | null {
	const token = cookies.get(CHALLENGE_COOKIE);
	if (!token) return null;
	const c = get<{ user_id: string; next: string | null; attempts: number }>('SELECT user_id, next, attempts FROM signin_challenges WHERE token = ? AND expires_at > ?', token, Date.now());
	if (!c || c.attempts >= CHALLENGE_ATTEMPTS) {
		endChallenge(cookies);
		return null;
	}
	run('UPDATE signin_challenges SET attempts = attempts + 1 WHERE token = ?', token);
	return { userId: c.user_id, next: c.next };
}

/** Whether this browser is half signed in (for the sign-in page to show the code step). */
export const hasChallenge = (cookies: Cookies) => {
	const token = cookies.get(CHALLENGE_COOKIE);
	return !!token && !!get('SELECT 1 FROM signin_challenges WHERE token = ? AND expires_at > ?', token, Date.now());
};

export function endChallenge(cookies: Cookies) {
	const token = cookies.get(CHALLENGE_COOKIE);
	if (token) run('DELETE FROM signin_challenges WHERE token = ?', token);
	cookies.delete(CHALLENGE_COOKIE, { path: '/login' });
}
