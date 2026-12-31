import { createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { get, run } from './db';
import { lockedUntil, recordFailedSignIn, type LockoutSettings } from './auth';

/**
 * Browsers a person has signed in with before. Their wrong passwords count apart from everyone else's: someone
 * guessing at an account from elsewhere locks it for strangers, and its owner still gets in at home.
 */

export const DEVICE_COOKIE = 'ladlewell_device';
const DAYS = 365;
const PER_PERSON = 20;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** The known device this browser is for an account, or null. */
function deviceOf(cookies: Cookies, userId: string): string | null {
	const token = cookies.get(DEVICE_COOKIE);
	return (token && get<{ id: string }>('SELECT id FROM known_devices WHERE id = ? AND user_id = ?', hash(token), userId)?.id) || null;
}

export const isKnownDevice = (cookies: Cookies, userId: string) => deviceOf(cookies, userId) !== null;

/** When this browser may try the account again (ms since epoch), or null when it may now. */
export function signInLockedUntil(cookies: Cookies, userId: string, now = Date.now()): number | null {
	const id = deviceOf(cookies, userId);
	if (!id) return lockedUntil(userId, now);
	const until = get<{ until: number | null }>('SELECT locked_until AS until FROM known_devices WHERE id = ?', id)?.until;
	return until && until > now ? until : null;
}

/** Count a wrong password or code against this browser if the account knows it, otherwise against the account. */
export function recordSignInFailure(cookies: Cookies, userId: string, policy: LockoutSettings, now = Date.now()): number | null {
	const id = deviceOf(cookies, userId);
	if (!id) return recordFailedSignIn(userId, policy, now);
	return policy.attempts <= 0 ? null : recordFailedSignIn(id, policy, now, 'known_devices');
}

/** After a good sign-in: remember this browser, with a clean count. */
export function rememberDevice(cookies: Cookies, userId: string, secure: boolean) {
	const known = deviceOf(cookies, userId);
	if (known) return void run('UPDATE known_devices SET login_attempts = 0, locked_until = NULL, used_at = ? WHERE id = ?', Date.now(), known);
	const token = randomBytes(32).toString('base64url');
	run('INSERT INTO known_devices (id, user_id, used_at) VALUES (?, ?, ?)', hash(token), userId, Date.now());
	run('DELETE FROM known_devices WHERE user_id = ? AND id NOT IN (SELECT id FROM known_devices WHERE user_id = ? ORDER BY used_at DESC LIMIT ?)', userId, userId, PER_PERSON);
	cookies.set(DEVICE_COOKIE, token, { path: '/login', httpOnly: true, sameSite: 'lax', secure, maxAge: DAYS * 86400 });
}
