import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { get, run, uid } from './db';

const SESSION_DAYS = 60;
export const SESSION_COOKIE = 'ladlewell_session';

export function hashPassword(pw: string): string {
	const salt = randomBytes(16);
	const hash = scryptSync(pw, salt, 64);
	return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
	const [algo, salt, hash] = stored.split('$');
	if (algo !== 'scrypt' || !salt || !hash) return false;
	const expected = Buffer.from(hash, 'base64');
	const actual = scryptSync(pw, Buffer.from(salt, 'base64'), expected.length);
	return timingSafeEqual(expected, actual);
}

export function userCount(): number {
	return (get<{ n: number }>('SELECT count(*) AS n FROM users')?.n ?? 0) as number;
}

export function createUser(email: string, name: string, password: string | null, isAdmin = false, householdId = 'home', provider?: { name: string; subject: string }) {
	const id = uid();
	run(
		'INSERT INTO users (id, email, name, password_hash, is_admin, household_id, auth_provider, auth_subject) VALUES (?,?,?,?,?,?,?,?)',
		id, email.trim(), name.trim(), password ? hashPassword(password) : '!', isAdmin, householdId, provider?.name ?? null, provider?.subject ?? null
	);
	return id;
}

type UserRow = { id: string; name: string; email: string; is_admin: number; household_id: string; locale: string | null };
const toUser = (r: UserRow) => ({ id: r.id, name: r.name, email: r.email, isAdmin: !!r.is_admin, householdId: r.household_id, locale: r.locale });
const USER_COLS = 'u.id, u.name, u.email, u.is_admin, u.household_id, u.locale';

export function startSession(userId: string, cookies: Cookies, secure: boolean) {
	const id = randomBytes(32).toString('base64url');
	const expires = Date.now() + SESSION_DAYS * 86400_000;
	run('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)', id, userId, expires);
	cookies.set(SESSION_COOKIE, id, { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: SESSION_DAYS * 86400 });
}

export function endSession(cookies: Cookies) {
	const id = cookies.get(SESSION_COOKIE);
	if (id) run('DELETE FROM sessions WHERE id = ?', id);
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function userFromSession(id: string | undefined) {
	if (!id) return null;
	const row = get<UserRow & { expires_at: number }>(
		`SELECT ${USER_COLS}, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
		id
	);
	if (!row) return null;
	if (row.expires_at < Date.now()) {
		run('DELETE FROM sessions WHERE id = ?', id);
		return null;
	}
	return toUser(row);
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Personal API tokens: shown once, stored hashed. Sent as "Authorization: Bearer lw_…". */
export function createApiToken(userId: string, name: string): string {
	const token = 'lw_' + randomBytes(24).toString('base64url');
	run('INSERT INTO api_tokens (id, user_id, name, token_hash) VALUES (?,?,?,?)', uid(), userId, name.trim() || 'API token', sha256(token));
	return token;
}

export function userFromToken(token: string | undefined) {
	if (!token?.startsWith('lw_')) return null;
	const row = get<UserRow & { tid: string }>(
		`SELECT ${USER_COLS}, t.id AS tid FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?`,
		sha256(token)
	);
	if (!row) return null;
	run("UPDATE api_tokens SET last_used_at = datetime('now') WHERE id = ?", row.tid);
	return toUser(row);
}

/** One-time links for invites and password resets. */
export function createInvite(createdBy: string, isAdmin: boolean, uses = 1, days = 7, householdId = 'home'): string {
	const token = randomBytes(18).toString('base64url');
	run('INSERT INTO invites (token, created_by, is_admin, uses_left, expires_at, household_id) VALUES (?,?,?,?,?,?)', token, createdBy, isAdmin, uses, Date.now() + days * 86400_000, householdId);
	return token;
}

export function createReset(userId: string, hours = 48): string {
	const token = randomBytes(18).toString('base64url');
	run('DELETE FROM password_resets WHERE user_id = ?', userId);
	run('INSERT INTO password_resets (token, user_id, expires_at) VALUES (?,?,?)', token, userId, Date.now() + hours * 3600_000);
	return token;
}
