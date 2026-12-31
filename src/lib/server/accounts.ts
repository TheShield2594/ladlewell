import type { Cookies } from '@sveltejs/kit';
import { endChallengesOf, twoFactorEnabled } from './two-factor';
import { all, get, run, tx } from './db';
import { createUser, hashPassword, startSession, unlockNames, unlockUser, verifyPassword } from './auth';
import { ldapConfig } from './sso';
import { mayHavePassword } from './sign-in-ways';
import { isLocale } from '$lib/i18n/core';

/** What a person changes about their own account, and how accounts are made from invites and reset links. */

export const MIN_PASSWORD = 8;

/** Whether another account uses this email (emails compare without case). */
export const emailTaken = (email: string, exceptId = '') => !!get('SELECT 1 FROM users WHERE email = ? AND id != ?', email.trim(), exceptId);

export function updateProfile(userId: string, p: { name: string; email: string; username: string }) {
	// A reset link went to the address before: it goes when that does.
	run('DELETE FROM password_resets WHERE user_id = ? AND (SELECT email FROM users WHERE id = user_id) != ?', userId, p.email.trim());
	run('UPDATE users SET name = ?, email = ?, username = ? WHERE id = ?', p.name.trim(), p.email.trim(), p.username.trim(), userId);
}

/** Set someone's language; anything not a known locale means "follow the browser". */
export function setLocale(userId: string, locale: string) {
	run('UPDATE users SET locale = ? WHERE id = ?', isLocale(locale) ? locale : null, userId);
}

export function passwordMatches(userId: string, password: string) {
	const u = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', userId);
	return !!u && verifyPassword(password, u.password_hash);
}

/** What could still get someone in, or show their plan, without the password: sessions, API tokens, unused reset links, half sign-ins and the calendar link. */
function endOtherAccess(userId: string) {
	run('DELETE FROM sessions WHERE user_id = ?', userId);
	run('DELETE FROM api_tokens WHERE user_id = ?', userId);
	run('UPDATE users SET ical_token = NULL WHERE id = ?', userId);
	run('DELETE FROM known_devices WHERE user_id = ?', userId);
	run('DELETE FROM password_resets WHERE user_id = ?', userId);
	endChallengesOf(userId);
}

/**
 * Change a password, sign out everywhere else and end API tokens: whoever knew the old one may have made some.
 * This browser gets a new session, so a copy of the old cookie stops working too.
 */
export function changePassword(userId: string, password: string, cookies: Cookies, secure = false) {
	tx(() => {
		run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), userId);
		endOtherAccess(userId);
		startSession(userId, cookies, secure);
	});
}

/** End every way into an account but its outside sign-in: sessions, the password, API tokens, reset and calendar links. */
export function endLocalAccess(userId: string) {
	run("UPDATE users SET password_hash = '!' WHERE id = ?", userId);
	endOtherAccess(userId);
}

export const apiTokens = (userId: string) =>
	all<{ id: string; name: string; created_at: string; last_used_at: string | null }>(
		'SELECT id, name, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC', userId
	);

export function revokeApiToken(userId: string, id: string) {
	run('DELETE FROM api_tokens WHERE id = ? AND user_id = ?', id, userId);
}

/** The account a forgotten-password email may go to: one that signs in with a password. */
export function resettableAccount(email: string) {
	const u = get<{ id: string; name: string }>("SELECT id, name FROM users WHERE email = ? AND password_hash != '!'", email.trim());
	return u && mayHavePassword(u.id) ? u : undefined;
}

/** Whether there's a password here to ask for (accounts of a sign-in provider have none). */
export const hasPassword = (userId: string) => !!get("SELECT 1 FROM users WHERE id = ? AND password_hash != '!'", userId);

export type Invite = { token: string; is_admin: number; household_id: string; by: string | null };

/** SQL: whoever made invite `i` could still make it. Rights that end take the links made with them along. */
export const INVITER_MAY = `EXISTS (SELECT 1 FROM users m WHERE m.id = i.created_by
	AND (m.is_admin OR (NOT i.is_admin AND m.household_id = i.household_id AND (m.can_invite OR m.can_manage_household))))`;

/** An invite that can still be used, with who made it. */
export const openInvite = (token: string | undefined, now = Date.now()) =>
	token
		? (get<Invite>(
				`SELECT i.token, i.is_admin, i.household_id, u.name AS by FROM invites i JOIN users u ON u.id = i.created_by WHERE i.token = ? AND i.uses_left > 0 AND i.expires_at > ? AND ${INVITER_MAY}`,
				token, now
			) ?? null)
		: null;

/**
 * Make an account, through an invite if there is one: the invite's household and role, and one use of it.
 * Returns the new account's id, or null if the invite ran out in the meantime.
 */
export function register(p: { email: string; name: string; password: string; username: string }, inviteToken?: string, now = Date.now()): string | null {
	return tx(() => {
		let inv: { is_admin: number; household_id: string } | undefined;
		if (inviteToken) {
			inv = get(`UPDATE invites AS i SET uses_left = uses_left - 1 WHERE token = ? AND uses_left > 0 AND expires_at > ? AND ${INVITER_MAY} RETURNING is_admin, household_id`, inviteToken, now);
			if (!inv) return null;
		}
		return createUser(p.email, p.name, p.password, !!inv?.is_admin, inv?.household_id ?? 'home', undefined, p.username);
	});
}

/** Who a reset link is for, while it still works: one an admin made, for as long as they are one. */
export function openReset(token: string, now = Date.now()) {
	const r = get<{ user_id: string; name: string }>(
		`SELECT p.user_id, u.name FROM password_resets p JOIN users u ON u.id = p.user_id WHERE p.token = ? AND p.expires_at > ?
		 AND (p.created_by IS NULL OR EXISTS (SELECT 1 FROM users m WHERE m.id = p.created_by AND m.is_admin))`, token, now
	);
	return r && mayHavePassword(r.user_id) ? r : undefined;
}

/**
 * Use a reset link: new password, the link and any lock gone, every session signed out and API tokens ended. With
 * two-step sign-in a lock stays: it also limits guesses at the code, which a reset link says nothing about.
 * Returns whose account it was.
 */
export function completeReset(token: string, password: string, now = Date.now()): string | null {
	return tx(() => {
		const r = openReset(token, now);
		if (!r) return null;
		run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), r.user_id);
		if (!twoFactorEnabled(r.user_id)) {
			unlockUser(r.user_id);
			// With a directory a name may be someone else's there: its count stays.
			if (!ldapConfig()) unlockNames(r.user_id);
		}
		endOtherAccess(r.user_id);
		return r.user_id;
	});
}
