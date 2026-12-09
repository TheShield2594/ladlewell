import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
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

export function createUser(email: string, name: string, password: string, isAdmin = false) {
	const id = uid();
	run('INSERT INTO users (id, email, name, password_hash, is_admin) VALUES (?, ?, ?, ?, ?)', id, email.trim(), name.trim(), hashPassword(password), isAdmin);
	return id;
}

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
	const row = get<{ id: string; name: string; email: string; is_admin: number; expires_at: number }>(
		'SELECT u.id, u.name, u.email, u.is_admin, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?',
		id
	);
	if (!row) return null;
	if (row.expires_at < Date.now()) {
		run('DELETE FROM sessions WHERE id = ?', id);
		return null;
	}
	return { id: row.id, name: row.name, email: row.email, isAdmin: !!row.is_admin };
}
