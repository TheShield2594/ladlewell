import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get } = await import('./db');
const auth = await import('./auth');
const accounts = await import('./accounts');
const { accountFor } = await import('./sso');

const jar = { get: () => undefined, set: () => {}, delete: () => {} } as never;
const who = (email: string, more = {}) => ({ provider: 'oidc' as const, subject: `sub-${email}`, email, name: 'Sam', admin: null, ...more });
/** An account someone made here with an address nobody checked, and everything that opens it. */
function claimed(email: string, admin = false) {
	const id = auth.createUser(email, 'Early', 'password1', admin);
	return { id, session: auth.startSession(id, jar, false), token: auth.createApiToken(id, 't'), reset: auth.createReset(id) };
}

describe('linking an account to an outside sign-in by email', () => {
	it('ends every other way into it', () => {
		const a = claimed('sam@x.test');
		expect(accountFor(who('SAM@x.test'), false)).toBe(a.id);
		expect(auth.userFromSession(a.session)).toBeNull();
		expect(auth.userFromToken(a.token)).toBeNull();
		expect(accounts.openReset(a.reset)).toBeUndefined();
		expect(accounts.passwordMatches(a.id, 'password1')).toBe(false);
		// Later sign-ins find it by the provider's id, and leave what was made since.
		const since = auth.createApiToken(a.id, 'mine');
		expect(accountFor(who('SAM@x.test'), false)).toBe(a.id);
		expect(auth.userFromToken(since)?.id).toBe(a.id);
	});

	it('leaves an admin their password', () => {
		const a = claimed('boss@x.test', true);
		accountFor(who('boss@x.test'), false);
		expect(accounts.passwordMatches(a.id, 'password1')).toBe(true);
	});

	it('takes an email the provider vouches for', () => {
		const a = claimed('kim@x.test');
		expect(() => accountFor(who('kim@x.test', { emailIs: 'unproven' }), true)).toThrow('Verify your email');
		expect(accounts.passwordMatches(a.id, 'password1')).toBe(true);
		expect(get<{ p: string | null }>('SELECT auth_provider AS p FROM users WHERE id = ?', a.id)!.p).toBeNull();
		// Without proof an account isn't handed from one person at the provider to another either.
		accountFor(who('kim@x.test', { emailIs: 'assumed' }), false);
		expect(() => accountFor(who('kim@x.test', { emailIs: 'assumed', subject: 'someone else' }), true)).toThrow('Verify your email');
		expect(accountFor(who('kim@x.test', { emailIs: 'proven', subject: 'new provider' }), false)).toBe(a.id);
	});
});
