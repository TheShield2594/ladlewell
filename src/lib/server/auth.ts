import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { get, run, uid, usernameBase, USERNAME_RE } from './db';
import { tokensAllowed } from './sign-in-ways';
import { translate } from '$lib/i18n/core';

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

/** A free user name: the one asked for if it's free, otherwise it with a number added. */
export function uniqueUsername(wanted: string, exceptId?: string): string {
	const base = usernameBase(wanted);
	for (let i = 1; ; i++) {
		const name = i === 1 ? base : `${base}${i}`;
		const hit = get<{ id: string }>('SELECT id FROM users WHERE username = ?', name);
		if (!hit || hit.id === exceptId) return name;
	}
}

/** Why a typed user name can't be used, or null when it can. Empty is fine: one is made up from the email. */
export function usernameProblem(username: string, locale: string | null | undefined, exceptId?: string): string | null {
	const u = username.trim();
	if (!u) return null;
	if (!USERNAME_RE.test(u)) return translate(locale, 'User names are 2–40 letters, digits, dots, dashes or underscores.');
	if (usernameTaken(u, exceptId)) return translate(locale, 'That user name is taken.');
	return null;
}

/** True when another account already has this user name (case ignored). */
export function usernameTaken(username: string, exceptId?: string): boolean {
	const hit = get<{ id: string }>('SELECT id FROM users WHERE username = ?', username.trim());
	return !!hit && hit.id !== exceptId;
}

export function createUser(email: string, name: string, password: string | null, isAdmin = false, householdId = 'home', provider?: { name: string; subject: string }, username?: string | null) {
	const id = uid();
	run(
		'INSERT INTO users (id, email, name, password_hash, is_admin, household_id, auth_provider, auth_subject, username) VALUES (?,?,?,?,?,?,?,?,?)',
		id, email.trim(), name.trim(), password ? hashPassword(password) : '!', isAdmin, householdId, provider?.name ?? null, provider?.subject ?? null,
		uniqueUsername(username?.trim() || email.split('@')[0] || name)
	);
	return id;
}

/** The account a sign-in form names: by email, or by user name. */
export function findLogin(login: string) {
	const l = login.trim();
	if (!l) return undefined;
	// Anyone may pick a user name, so an account's name in the directory (LDAP) goes before it.
	return get<{ id: string; password_hash: string; auth_provider: string | null; is_admin: number }>(
		`SELECT id, password_hash, auth_provider, is_admin FROM users
		 WHERE lower(email) = lower(?1) OR username = ?1 OR (auth_provider = 'ldap' AND lower(auth_subject) = lower(?1))
		 ORDER BY lower(email) = lower(?1) DESC, (auth_provider IS 'ldap' AND lower(auth_subject) = lower(?1)) DESC LIMIT 1`, l
	);
}

/**
 * What someone may do besides the basics. Admins may do everything.
 * invite: make invite links to their household. manage: foods, units and aisles (data management).
 * organize: rename, merge and delete categories, tags and tools. manageHousehold: their household's members' permissions,
 * recipe defaults and invite links.
 */
export const PERMISSIONS = ['invite', 'manage', 'organize', 'manageHousehold'] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type Permissions = Record<Permission, boolean>;
export const PERMISSION_COLUMNS: Record<Permission, string> = { invite: 'can_invite', manage: 'can_manage', organize: 'can_organize', manageHousehold: 'can_manage_household' };

type PermRow = { is_admin: number; can_invite: number; can_manage: number; can_organize: number; can_manage_household: number };
export const permissionsOf = (r: PermRow): Permissions => {
	const admin = !!r.is_admin;
	return { invite: admin || !!r.can_invite, manage: admin || !!r.can_manage, organize: admin || !!r.can_organize, manageHousehold: admin || !!r.can_manage_household };
};

/** Change some of a person's permissions, leaving the rest. */
export function setPermissions(userId: string, patch: Partial<Permissions>) {
	for (const k of PERMISSIONS) if (patch[k] !== undefined) run(`UPDATE users SET ${PERMISSION_COLUMNS[k]} = ? WHERE id = ?`, patch[k], userId);
}

/** Whether `actor` may change `target`'s permissions: admins anyone's, household managers those of non-admins in their household. */
export function canEditPermissions(actor: { id: string; isAdmin: boolean; householdId: string; can: Permissions }, target: { is_admin: number; household_id: string }) {
	if (actor.isAdmin) return true;
	return actor.can.manageHousehold && !target.is_admin && target.household_id === actor.householdId;
}

/** Those of the asked-for permissions `actor` may hand out or take away: only ones they have themselves. */
export const grantable = (actor: { can: Permissions }, wanted: Permissions): Partial<Permissions> =>
	Object.fromEntries(PERMISSIONS.filter((k) => actor.can[k]).map((k) => [k, wanted[k]]));

type UserRow = PermRow & { id: string; name: string; email: string; username: string | null; household_id: string; locale: string | null; avatar: string | null };
const toUser = (r: UserRow) => ({
	id: r.id, name: r.name, email: r.email, username: r.username ?? '', isAdmin: !!r.is_admin, householdId: r.household_id, locale: r.locale, avatar: r.avatar, can: permissionsOf(r)
});
export type SignedInUser = ReturnType<typeof toUser>;

/** Which settings pages someone may open: their own always, Household with invite or household rights, the rest admins only. */
export function mayOpenSettings(user: SignedInUser | null, path: string) {
	if (!user) return false;
	if (user.isAdmin || path === '/settings' || path === '/settings/') return true;
	if (path === '/settings/household' || path.startsWith('/settings/household/')) return user.can.invite || user.can.manageHousehold;
	return false;
}
const USER_COLS = 'u.id, u.name, u.email, u.username, u.is_admin, u.household_id, u.locale, u.avatar, u.can_invite, u.can_manage, u.can_organize, u.can_manage_household';

export function startSession(userId: string, cookies: Cookies, secure: boolean, days = SESSION_DAYS) {
	const id = randomBytes(32).toString('base64url');
	const expires = Date.now() + days * 86400_000;
	run('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)', id, userId, expires);
	cookies.set(SESSION_COOKIE, id, { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: days * 86400 });
	return id;
}

export function endSession(cookies: Cookies) {
	const id = cookies.get(SESSION_COOKIE);
	if (id) run('DELETE FROM sessions WHERE id = ?', id);
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** Sign out every other session but this browser's: one person's (a new second step), or everyone's, with all API tokens. */
export function endOtherSessions(cookies: Cookies, userId?: string) {
	const keep = cookies.get(SESSION_COOKIE) ?? '';
	if (userId) run('DELETE FROM sessions WHERE user_id = ? AND id != ?', userId, keep);
	else {
		run('DELETE FROM sessions WHERE id != ?', keep);
		run('DELETE FROM api_tokens');
	}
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
	const row = get<UserRow & { tid: string; auth_provider: string | null; provider_seen_at: number | null }>(
		`SELECT ${USER_COLS}, u.auth_provider, u.provider_seen_at, t.id AS tid FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?`,
		sha256(token)
	);
	if (!row || !tokensAllowed(row)) return null;
	run("UPDATE api_tokens SET last_used_at = datetime('now') WHERE id = ?", row.tid);
	return toUser(row);
}

/** Who a request's credential belongs to now. A request can be held open while its body arrives, and rights change meanwhile. */
export const currentUser = (request: Request, cookies: Cookies) => {
	const token = bearerOf(request);
	return token ? userFromToken(token) : userFromSession(cookies.get(SESSION_COOKIE));
};
export const bearerOf = (request: Request) => request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];

/** Sign-in lockout: after `attempts` wrong passwords in a row an account is locked for `minutes`. 0 attempts turns it off. */
export interface LockoutSettings { attempts: number; minutes: number }

/** When the account is locked until (ms since epoch), or null when it isn't locked now. */
export function lockedUntil(userId: string, now = Date.now()): number | null {
	const r = get<{ locked_until: number | null }>('SELECT locked_until FROM users WHERE id = ?', userId);
	return r?.locked_until && r.locked_until > now ? r.locked_until : null;
}

/** Count a wrong password for an account, or for one of its known devices. Returns when it's now locked until, or null. */
export function recordFailedSignIn(id: string, policy: LockoutSettings, now = Date.now(), table: 'users' | 'known_devices' = 'users'): number | null {
	if (policy.attempts <= 0) return null;
	const r = get<{ login_attempts: number; locked_until: number | null; failed_at: number | null }>(`SELECT login_attempts, locked_until, failed_at FROM ${table} WHERE id = ?`, id);
	if (!r) return null;
	// A lock still running stays as it is (two attempts can be checked before either finishes).
	if (r.locked_until && r.locked_until > now) return r.locked_until;
	// A lock that has run out starts the count again, and so does as long without a wrong one.
	const old = r.failed_at !== null && now - r.failed_at >= Math.max(1, policy.minutes) * 60_000;
	const attempts = (r.locked_until || old ? 0 : r.login_attempts) + 1;
	if (attempts >= policy.attempts) {
		const until = now + Math.max(1, policy.minutes) * 60_000;
		run(`UPDATE ${table} SET login_attempts = 0, locked_until = ?, failed_at = ? WHERE id = ?`, until, now, id);
		return until;
	}
	run(`UPDATE ${table} SET login_attempts = ?, locked_until = NULL, failed_at = ? WHERE id = ?`, attempts, now, id);
	return null;
}

/**
 * Names typed at sign-in count and lock the same way, in memory, whether or not there's an account, and only this lock
 * is told to strangers: so the answer never says whether an account exists, or which email and user name go together.
 * A count nobody added to for as long as a lock lasts is forgotten.
 */
const names = new Map<string, { attempts: number; until: number | null; at: number }>();
/** A name as a directory compares it: without regard to case, accents, width or extra spaces. Hashed, as it may be of any length. */
const nameKey = (login: string) => sha256(login.normalize('NFKD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase());

export function nameLockedUntil(login: string, now = Date.now()): number | null {
	const u = names.get(nameKey(login));
	return u?.until && u.until > now ? u.until : null;
}

export function recordNameFailure(login: string, policy: LockoutSettings, now = Date.now()): number | null {
	if (policy.attempts <= 0) return null;
	const k = nameKey(login);
	const u = names.get(k);
	if (u?.until && u.until > now) return u.until;
	const attempts = (u && !u.until && now - u.at < Math.max(1, policy.minutes) * 60_000 ? u.attempts : 0) + 1;
	if (names.size >= 10_000 && !u) {
		// Forget the oldest names rather than grow without bound.
		for (const key of [...names.keys()].slice(0, 1000)) names.delete(key);
	}
	const until = attempts >= policy.attempts ? now + Math.max(1, policy.minutes) * 60_000 : null;
	names.set(k, { attempts: until ? 0 : attempts, until, at: now });
	return until;
}

export const forgetNameFailures = (login: string) => void names.delete(nameKey(login));

/** Forget the counts for an account's own names, when an admin unlocks it or its password was reset. */
export function unlockNames(userId: string) {
	const u = get<{ email: string; username: string | null; auth_provider: string | null; auth_subject: string | null }>('SELECT email, username, auth_provider, auth_subject FROM users WHERE id = ?', userId);
	for (const name of [u?.email, u?.username, u?.auth_provider === 'ldap' ? u.auth_subject : null]) if (name) forgetNameFailures(name);
}

/** A good sign-in, an admin's unlock, or a password reset without two-step sign-in clears the count and any lock. */
export function unlockUser(userId: string) {
	run('UPDATE users SET login_attempts = 0, locked_until = NULL WHERE id = ?', userId);
}

/** One-time links for invites and password resets. */
export function createInvite(createdBy: string, isAdmin: boolean, uses = 1, days = 7, householdId = 'home'): string {
	const token = randomBytes(18).toString('base64url');
	run('INSERT INTO invites (token, created_by, is_admin, uses_left, expires_at, household_id) VALUES (?,?,?,?,?,?)', token, createdBy, isAdmin, uses, Date.now() + days * 86400_000, householdId);
	return token;
}

/** A reset link, made by an admin (`by`) or asked for from the sign-in page. A new one replaces the last of its kind only. */
export function createReset(userId: string, hours = 48, by: string | null = null): string {
	const token = randomBytes(18).toString('base64url');
	run('DELETE FROM password_resets WHERE user_id = ? AND (created_by IS NULL) = ?', userId, by === null);
	run('INSERT INTO password_resets (token, user_id, expires_at, created_by) VALUES (?,?,?,?)', token, userId, Date.now() + hours * 3600_000, by);
	return token;
}
