import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get } = await import('./db');
const auth = await import('./auth');
const accounts = await import('./accounts');
const members = await import('./members');
const households = await import('./households');

const cookies = (keep = '') => ({ get: () => keep, set: () => {}, delete: () => {} }) as never;
const owner = auth.createUser('Owner@x.test', 'Owner', 'password123', true);

describe('accounts', () => {
	it('compare emails without case', () => {
		expect(accounts.emailTaken('owner@X.test')).toBe(true);
		expect(accounts.emailTaken('owner@x.test', owner)).toBe(false);
		expect(accounts.resettableAccount('OWNER@x.test')?.id).toBe(owner);
		auth.createUser('sso@x.test', 'Sso', null);
		expect(accounts.resettableAccount('sso@x.test')).toBeUndefined();
		expect(accounts.emailTaken('sso@x.test')).toBe(true);
	});

	it('change a password and sign out other browsers', () => {
		const here = auth.startSession(owner, cookies(), false);
		const there = auth.startSession(owner, cookies(), false);
		expect(accounts.passwordMatches(owner, 'password123')).toBe(true);
		let now = here;
		accounts.changePassword(owner, 'newpassword', { get: () => now, set: (_: string, v: string) => (now = v), delete: () => {} } as never);
		expect(accounts.passwordMatches(owner, 'password123')).toBe(false);
		expect(accounts.passwordMatches(owner, 'newpassword')).toBe(true);
		// This browser stays signed in, with a new session: a copy of the old cookie is no use.
		expect(auth.userFromSession(now)?.id).toBe(owner);
		expect(auth.userFromSession(here)).toBeNull();
		expect(auth.userFromSession(there)).toBeNull();
	});

	it('only keep known languages', () => {
		accounts.setLocale(owner, 'xx');
		expect(get<{ locale: string | null }>('SELECT locale FROM users WHERE id = ?', owner)!.locale).toBeNull();
	});

	it('use up an invite as people sign up with it', () => {
		const away = households.addHousehold('Away');
		const token = auth.createInvite(owner, false, 1, 7, away);
		expect(accounts.openInvite(token)?.by).toBe('Owner');
		const id = accounts.register({ email: 'a@x.test', name: 'A', password: 'password123', username: 'a' }, token);
		expect(auth.userFromSession(auth.startSession(id!, cookies(), false))).toMatchObject({ householdId: away, isAdmin: false });
		expect(accounts.openInvite(token)).toBeNull();
		expect(accounts.register({ email: 'b@x.test', name: 'B', password: 'password123', username: 'b' }, token)).toBeNull();
		expect(accounts.emailTaken('b@x.test')).toBe(false);
	});

	it('give an invite back if the account cannot be made', () => {
		const token = auth.createInvite(owner, false, 1);
		expect(() => accounts.register({ email: 'a@x.test', name: 'A2', password: 'password123', username: 'a2' }, token)).toThrow();
		expect(accounts.openInvite(token)).not.toBeNull();
	});

	it('use a reset link once', () => {
		const token = auth.createReset(owner);
		const session = auth.startSession(owner, cookies(), false);
		expect(accounts.openReset(token)?.name).toBe('Owner');
		expect(accounts.completeReset(token, 'resetpassword')).toBe(owner);
		expect(accounts.passwordMatches(owner, 'resetpassword')).toBe(true);
		expect(auth.userFromSession(session)).toBeNull();
		expect(accounts.completeReset(token, 'again12345')).toBeNull();
	});

	it('leave no other way in after a new password', () => {
		const old = auth.createReset(owner);
		const apiToken = auth.createApiToken(owner, 'script');
		expect(auth.userFromToken(apiToken)?.id).toBe(owner);
		accounts.changePassword(owner, 'changedpassword', cookies());
		expect(accounts.openReset(old)).toBeUndefined();
		expect(auth.userFromToken(apiToken)).toBeNull();

		const another = auth.createApiToken(owner, 'script');
		accounts.completeReset(auth.createReset(owner), 'resetpassword');
		expect(auth.userFromToken(another)).toBeNull();
	});

	it('end links with the rights of whoever made them', () => {
		const boss = auth.createUser('boss@x.test', 'Boss', 'password1', true);
		const [admin, plain, reset] = [auth.createInvite(boss, true), auth.createInvite(boss, false), auth.createReset(owner, 48, boss)];
		// One asked for from the sign-in page doesn't replace an admin's, or the other way round.
		const asked = auth.createReset(owner);
		expect([accounts.openReset(reset), accounts.openReset(asked)]).not.toContain(undefined);
		members.setAdmin(boss, false);
		expect([admin, plain].map((t) => accounts.openInvite(t))).toEqual([null, null]);
		expect(accounts.register({ email: 'n@x.test', name: 'N', password: 'password1', username: '' }, admin)).toBeNull();
		expect(accounts.openReset(reset)).toBeUndefined();
		expect(accounts.openReset(asked)).toBeDefined();
		// With the right to invite, a plain invite to their own household works, and stops when they move.
		auth.setPermissions(boss, { invite: true, manageHousehold: true });
		expect([admin, plain].map((t) => !!accounts.openInvite(t))).toEqual([false, true]);
		members.moveMember(boss, households.addHousehold('Elsewhere'));
		expect(accounts.openInvite(plain)).toBeNull();
		expect(auth.userFromSession(auth.startSession(boss, cookies(), false))?.can).toMatchObject({ invite: true, manageHousehold: false });
	});

	it('drop a reset link sent to an address that has since changed', () => {
		const link = auth.createReset(owner);
		accounts.updateProfile(owner, { name: 'Owner', email: 'Owner@x.test', username: 'owner' });
		expect(accounts.openReset(link)).toBeDefined();
		accounts.updateProfile(owner, { name: 'Owner', email: 'new@x.test', username: 'owner' });
		expect(accounts.openReset(link)).toBeUndefined();
	});
});
