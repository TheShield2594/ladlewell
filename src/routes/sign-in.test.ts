import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');

/** The directory: who's in it, and how often it was asked. */
const directory = { people: {} as Record<string, string>, asked: 0 };
vi.mock('ldapts', () => ({
	Client: class {
		async bind(dn: string, pw: string) { if (dn.startsWith('uid=') && directory.people[dn.slice(4)] !== pw) throw new Error('no'); }
		async search(_: string, o: { filter: string }) {
			directory.asked++;
			await new Promise((r) => setTimeout(r, 5));
			const uid = Object.keys(directory.people).find((p) => o.filter.includes(`(uid=${p})`));
			return { searchEntries: uid ? [{ dn: `uid=${uid}`, uid, mail: `${uid}@dir.test`, name: uid }] : [] };
		}
		async unbind() {}
	}
}));

const { get, run } = await import('$lib/server/db');
const auth = await import('$lib/server/auth');
const accounts = await import('$lib/server/accounts');
const { accountFor, recheckLdap, ldapConfig } = await import('$lib/server/sso');
const { setSetting } = await import('$lib/server/settings');
const { beginTwoFactor, confirmTwoFactor } = await import('$lib/server/two-factor');
const { totpCode, totpStep } = await import('$lib/server/totp');
const login = await import('./(auth)/login/+page.server');
const settings = await import('./(app)/settings/+page.server');

/** A browser: its cookies stay between requests. */
const browser = () => {
	const m = new Map<string, string>();
	return { get: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v), delete: (k: string) => void m.delete(k) };
};
const post = (fields: Record<string, string>, cookies = browser(), user: object | null = null) => {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return { request: new Request('http://x.test/', { method: 'POST', body }), cookies, url: new URL('http://x.test/'), locals: { user, locale: 'en' } } as never;
};
/** Sign in: 303 when it worked, otherwise the status of the refusal. */
const signIn = async (email: string, password: string, cookies = browser()) => {
	try {
		return ((await login.actions.default(post({ email, password }, cookies))) as { status?: number })?.status ?? 200;
	} catch (e) {
		return (e as { status: number }).status;
	}
};

beforeEach(() => {
	run('DELETE FROM users');
	directory.people = {};
	directory.asked = 0;
	for (const k of ['LDAP_AUTH_ENABLED', 'LDAP_SERVER_URL', 'LDAP_BASE_DN', 'OIDC_CONFIGURATION_URL', 'OIDC_CLIENT_ID']) delete process.env[k];
	setSetting('lockoutAttempts', 5);
	for (const n of ['ann@x.test', 'sso@x.test', 'eve', 'dan']) auth.forgetNameFailures(n);
});
const withDirectory = () => Object.assign(process.env, { LDAP_AUTH_ENABLED: 'true', LDAP_SERVER_URL: 'ldap://x', LDAP_BASE_DN: 'dc=x' });

describe('the sign-in form', () => {
	it('lets someone in from a browser they used before while strangers’ guesses lock the account', async () => {
		auth.createUser('ann@x.test', 'Ann', 'password1');
		const home = browser();
		expect(await signIn('ann@x.test', 'password1', home)).toBe(303);
		for (let i = 0; i < 5; i++) await signIn('ann@x.test', 'guess');
		expect(await signIn('ann@x.test', 'password1')).toBe(429);
		expect(await signIn('ann@x.test', 'password1', home)).toBe(303);
		// Guesses from there are limited too.
		for (let i = 0; i < 5; i++) await signIn('ann@x.test', 'guess', home);
		expect(await signIn('ann@x.test', 'password1', home)).toBe(429);
	});

	it('doesn’t tell which email and user name go together, or that there’s an account', async () => {
		auth.createUser('ann@x.test', 'Ann', 'password1', false, 'home', undefined, 'annie');
		const answers = async (names: string[], password = 'guess') => {
			const seen = [];
			for (const n of names) seen.push(await signIn(n, password));
			return seen;
		};
		// The same for an account as for one that isn't there.
		const [there, not] = [await answers(Array(6).fill('ann@x.test')), await answers(Array(6).fill('bob@x.test'))];
		expect(there).toEqual([400, 400, 400, 400, 429, 429]);
		expect(not).toEqual(there);
		// Nor do guesses under one name buy more under the other: the right password isn't either, for now.
		expect(await answers(['annie', 'bob'])).toEqual([400, 400]);
		expect(await signIn('annie', 'password1')).toBe(400);
		expect(await answers(Array(4).fill('annie'))).toEqual([400, 400, 429, 429]);
		// An admin's unlock is for all of its names.
		const { actions } = await import('./(app)/settings/household/+page.server');
		const boss = auth.userFromSession(auth.startSession(auth.createUser('boss@x.test', 'Boss', 'password1', true), browser() as never, false));
		await actions.unlock(post({ id: get<{ id: string }>("SELECT id FROM users WHERE username = 'annie'")!.id }, undefined, boss));
		expect(await signIn('ann@x.test', 'password1')).toBe(303);
		expect(await signIn('annie', 'password1')).toBe(303);
	});

	it('doesn’t count last week’s typos with today’s', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		auth.createUser('tim@x.test', 'Tim', 'password1');
		for (let i = 0; i < 4; i++) await signIn('tim@x.test', 'typo');
		vi.advanceTimersByTime(7 * 86400_000);
		expect(await signIn('tim@x.test', 'typo')).toBe(400);
		expect(await signIn('tim@x.test', 'password1')).toBe(303);
		vi.useRealTimers();
	});

	it('lets someone in with a new password after a reset, however many guesses there were', async () => {
		const id = auth.createUser('ria@x.test', 'Ria', 'password1');
		for (let i = 0; i < 5; i++) await signIn('ria@x.test', 'guess');
		accounts.completeReset(auth.createReset(id), 'password2');
		expect(await signIn('ria@x.test', 'password2')).toBe(303);
	});

	it('counts guesses sent all at once', async () => {
		withDirectory();
		directory.people = { dan: 'right' };
		const all = await Promise.all(Array.from({ length: 20 }, () => signIn('dan', 'wrong')));
		expect(all.filter((s) => s === 400).length).toBeLessThan(5);
		expect(directory.asked).toBe(5);
	});

	it('counts guesses at a name in the directory whoever has it as a user name here', async () => {
		withDirectory();
		directory.people = { eve: 'right' };
		const mal = auth.createUser('mal@x.test', 'Mal', 'password1', false, 'home', undefined, 'eve');
		for (let i = 0; i < 8; i++) {
			await signIn(i % 2 ? 'ÉVE ' : 'eve', 'wrong');
			auth.unlockUser(mal);
		}
		expect(directory.asked).toBe(5);
		expect(await signIn('eve', 'right')).toBe(429);
	});

	it('doesn’t take an old password for an account of a provider that’s set up', async () => {
		const id = auth.createUser('sso@x.test', 'Sso', 'password1');
		run("UPDATE users SET auth_provider = 'oidc', auth_subject = 's' WHERE id = ?", id);
		const reset = auth.createReset(id);
		Object.assign(process.env, { OIDC_CONFIGURATION_URL: 'http://idp', OIDC_CLIENT_ID: 'x' });
		expect(await signIn('sso@x.test', 'password1')).toBe(400);
		expect(accounts.openReset(reset)).toBeUndefined();
		expect(accounts.resettableAccount('sso@x.test')).toBeUndefined();
		// Admins keep theirs, and so does everyone once the provider is gone.
		run('UPDATE users SET is_admin = 1');
		expect(await signIn('sso@x.test', 'password1')).toBe(303);
		run('UPDATE users SET is_admin = 0');
		delete process.env.OIDC_CONFIGURATION_URL;
		expect(await signIn('sso@x.test', 'password1')).toBe(303);
	});

	it('limits guesses at a code even with the lockout off', async () => {
		setSetting('lockoutAttempts', 0);
		const id = auth.createUser('ann@x.test', 'Ann', 'password1');
		const { secret } = beginTwoFactor(id, 'a', 'L')!;
		confirmTwoFactor(id, totpCode(secret, totpStep(Date.now())));
		const jar = browser();
		let last = 0;
		for (let i = 0; i < 10; i++) {
			if (i % 5 === 0) await signIn('ann@x.test', 'password1', jar);
			last = ((await login.actions.default(post({ code: '000000' }, jar))) as { status: number }).status;
		}
		expect(last).toBe(429);
	});
});

describe('people the directory no longer has', () => {
	it('are signed out', async () => {
		withDirectory();
		directory.people = { dan: 'a', eva: 'b' };
		const [dan, eva] = ['dan', 'eva'].map((s) => accountFor({ provider: 'ldap', subject: s, email: `${s}@dir.test`, name: s, admin: null }, true));
		const [a, b] = [dan, eva].map((id) => auth.startSession(id, browser() as never, false));
		const token = auth.createApiToken(dan, 't');
		delete directory.people.dan;
		expect(await recheckLdap(ldapConfig()!)).toEqual([dan]);
		expect([auth.userFromSession(a), auth.userFromToken(token), auth.userFromSession(b)?.id]).toEqual([null, null, eva]);
		// Nobody at all in it is a problem with the directory.
		directory.people = {};
		expect(await recheckLdap(ldapConfig()!)).toEqual([]);
		expect(auth.userFromSession(b)?.id).toBe(eva);
	});

	it('don’t get an admin’s account by its email', () => {
		const boss = auth.createUser('boss@x.test', 'Boss', 'password1', true);
		const who = { provider: 'ldap' as const, subject: 'mal', email: 'boss@x.test', emailIs: 'assumed' as const, name: 'Mal' };
		expect(() => accountFor({ ...who, admin: null }, true)).toThrow('admin');
		expect(accountFor({ ...who, admin: true }, true)).toBe(boss);
	});

	it('aren’t taken for someone with the same id at another provider', () => {
		const at = (issuer: string, email: string) => accountFor({ provider: 'oidc', subject: '1', issuer, email, name: 'X', admin: null }, true);
		const one = at('https://one', 'one@x.test');
		expect(at('https://one', 'one@x.test')).toBe(one);
		expect(at('https://two', 'two@x.test')).not.toBe(one);
	});
});

describe('API tokens', () => {
	const DAY = 86400_000;
	it('of a single sign-on account pause until its owner signs in there again', () => {
		Object.assign(process.env, { OIDC_CONFIGURATION_URL: 'http://idp', OIDC_CLIENT_ID: 'x' });
		vi.useFakeTimers({ toFake: ['Date'] });
		const who = { provider: 'oidc' as const, subject: 's', email: 'sso@x.test', name: 'Sso', admin: true };
		const id = accountFor(who, true);
		const [theirs, local] = [id, auth.createUser('ann@x.test', 'Ann', 'password1')].map((u) => auth.createApiToken(u, 't'));
		vi.advanceTimersByTime(13 * DAY);
		expect(auth.userFromToken(theirs)?.id).toBe(id);
		vi.advanceTimersByTime(2 * DAY);
		expect(auth.userFromToken(theirs)).toBeNull();
		expect(auth.userFromToken(local)).not.toBeNull();
		process.env.SSO_SESSION_DAYS = '30';
		expect(auth.userFromToken(theirs)?.id).toBe(id);
		delete process.env.SSO_SESSION_DAYS;
		accountFor(who, true);
		expect(auth.userFromToken(theirs)?.id).toBe(id);
		vi.advanceTimersByTime(15 * DAY);
		// With the provider gone there's nowhere to sign in again.
		delete process.env.OIDC_CONFIGURATION_URL;
		expect(auth.userFromToken(theirs)?.id).toBe(id);
		vi.useRealTimers();
	});

	it('end when an admin signs everyone else out, theirs included', async () => {
		const { actions } = await import('./(app)/settings/maintenance/+page.server');
		const [boss, ann] = [auth.createUser('boss@x.test', 'Boss', 'password1', true), auth.createUser('ann@x.test', 'Ann', 'password1')];
		const jar = browser();
		const [mine, hers] = [auth.startSession(boss, jar as never, false), auth.startSession(ann, browser() as never, false)];
		const tokens = [boss, ann].map((u) => auth.createApiToken(u, 't'));
		await actions.sessions(post({}, jar, auth.userFromSession(mine)));
		expect([auth.userFromSession(mine)?.id, auth.userFromSession(hers), ...tokens.map((t) => auth.userFromToken(t))]).toEqual([boss, null, null, null]);
	});

	it('stay when a second step is set up: only other browsers are signed out', () => {
		const id = auth.createUser('ann@x.test', 'Ann', 'password1');
		const token = auth.createApiToken(id, 't');
		auth.endOtherSessions(browser() as never, id);
		expect(auth.userFromToken(token)?.id).toBe(id);
	});
});

describe('your own settings', () => {
	it('take the password for a new email or a second step, a few tries at a time', async () => {
		const id = auth.createUser('ann@x.test', 'Ann', 'password1');
		const me = auth.userFromSession(auth.startSession(id, browser() as never, false))!;
		const email = () => get<{ e: string }>('SELECT email AS e FROM users WHERE id = ?', id)!.e;
		const profile = (current: string) => settings.actions.profile(post({ name: 'Ann', email: 'new@x.test', username: 'ann', current }, undefined, me));
		expect(await profile('')).toMatchObject({ status: 400 });
		expect(await profile('wrong')).toMatchObject({ status: 400 });
		expect(email()).toBe('ann@x.test');
		expect(await profile('password1')).toMatchObject({ profileSaved: true });
		expect(email()).toBe('new@x.test');

		expect(await settings.actions.twoFactorStart(post({ current: '' }, undefined, me))).toMatchObject({ status: 400 });
		const other = auth.startSession(id, browser() as never, false);
		const { totpSetup } = (await settings.actions.twoFactorStart(post({ current: 'password1' }, undefined, me))) as { totpSetup: { secret: string } };
		// Only the page that was shown the key gets to see it again, or to finish.
		const wrong = (await settings.actions.twoFactorConfirm(post({ code: '000000' }, undefined, me))) as unknown as { data: { totpSetup?: object } };
		expect(wrong.data.totpSetup).toBeUndefined();
		const code = totpCode(totpSetup.secret, totpStep(Date.now()));
		expect(await settings.actions.twoFactorConfirm(post({ code }, undefined, me))).toMatchObject({ status: 400 });
		expect(await settings.actions.twoFactorConfirm(post({ code, secret: totpSetup.secret }, undefined, me))).toHaveProperty('recoveryCodes');
		expect(auth.userFromSession(other)).toBeNull();

		for (let i = 0; i < 5; i++) await settings.actions.password(post({ current: 'wrong', next: 'password2' }, undefined, me));
		expect(await settings.actions.password(post({ current: 'password1', next: 'password2' }, undefined, me))).toMatchObject({ data: { pwError: expect.stringContaining('Too many') } });
	});
});
