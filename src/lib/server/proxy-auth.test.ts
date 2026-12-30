import { beforeEach, describe, expect, it, vi } from 'vitest';

const signedIn: { subject: string; email: string | null; admin: boolean | null; signup: boolean }[] = [];
vi.mock('./sso', () => ({
	SignInRefused: class extends Error {},
	endProviderAccess: () => {},
	accountFor: (id: { subject: string; email: string | null; admin: boolean | null }, signup: boolean) => {
		signedIn.push({ subject: id.subject, email: id.email, admin: id.admin, signup });
		return 'user-' + id.subject;
	}
}));

const pa = await import('./proxy-auth');

const headers = (h: Record<string, string>) => new Headers(h);

beforeEach(() => {
	signedIn.length = 0;
	for (const k of Object.keys(process.env)) if (k.startsWith('REVERSE_PROXY_')) delete process.env[k];
});

describe('reverse proxy sign-in', () => {
	it('stays off without trusted proxy addresses', () => {
		process.env.REVERSE_PROXY_AUTH_ENABLED = 'true';
		expect(pa.proxyAuthConfig()).toBe(null);
		expect(pa.proxySignIn('10.0.0.2', headers({ 'remote-user': 'sam' }))).toBe(null);
	});

	it('trusts only the configured addresses and ranges', () => {
		process.env.REVERSE_PROXY_TRUSTED_PROXIES = '10.0.0.0/24, 192.168.1.5 ,fd00::/8, nonsense';
		const c = pa.proxyAuthConfig()!;
		expect(pa.fromTrustedProxy(c, '10.0.0.77')).toBe(true);
		expect(pa.fromTrustedProxy(c, '::ffff:10.0.0.77')).toBe(true);
		expect(pa.fromTrustedProxy(c, '10.0.1.1')).toBe(false);
		expect(pa.fromTrustedProxy(c, '192.168.1.5')).toBe(true);
		expect(pa.fromTrustedProxy(c, '192.168.1.6')).toBe(false);
		expect(pa.fromTrustedProxy(c, 'fd12::1')).toBe(true);
		expect(pa.fromTrustedProxy(c, null)).toBe(false);
	});

	it('ignores the header from anyone else', () => {
		process.env.REVERSE_PROXY_TRUSTED_PROXIES = '10.0.0.1';
		expect(pa.proxySignIn('203.0.113.9', headers({ 'remote-user': 'sam', 'remote-email': 'sam@x.test' }))).toBe(null);
		expect(signedIn).toEqual([]);
	});

	it('creates or links the account from the headers', () => {
		process.env.REVERSE_PROXY_TRUSTED_PROXIES = '10.0.0.1';
		process.env.REVERSE_PROXY_USER_HEADER = 'X-Forwarded-User';
		process.env.REVERSE_PROXY_ADMIN_GROUP = 'admins';
		expect(pa.proxySignIn('10.0.0.1', headers({ 'x-forwarded-user': 'sam', 'remote-email': 'sam@x.test', 'remote-groups': 'cooks,admins' }))).toBe('user-sam');
		expect(signedIn).toEqual([{ subject: 'sam', email: 'sam@x.test', admin: true, signup: true }]);
		// No header: nothing to do
		expect(pa.proxySignIn('10.0.0.1', headers({}))).toBe(null);
	});

	it('uses an email-shaped user name as the email', () => {
		process.env.REVERSE_PROXY_TRUSTED_PROXIES = '10.0.0.1';
		process.env.REVERSE_PROXY_SIGNUP_ENABLED = 'false';
		pa.proxySignIn('10.0.0.1', headers({ 'remote-user': 'kim@x.test' }));
		expect(signedIn).toEqual([{ subject: 'kim@x.test', email: 'kim@x.test', admin: null, signup: false }]);
	});

	it('keeps people outside the user group out', () => {
		process.env.REVERSE_PROXY_TRUSTED_PROXIES = '10.0.0.1';
		process.env.REVERSE_PROXY_USER_GROUP = 'cooks';
		expect(() => pa.proxySignIn('10.0.0.1', headers({ 'remote-user': 'sam', 'remote-groups': 'other' }))).toThrow(/not in the group/);
		expect(pa.proxySignIn('10.0.0.1', headers({ 'remote-user': 'sam', 'remote-groups': 'cooks' }))).toBe('user-sam');
	});
});

describe('reverse proxy hardening', () => {
	it('ignores a range with an empty or bad prefix instead of trusting everyone', () => {
		const list = pa.trustedList('10.0.0.1/, 10.0.0.2/x, 10.0.0.3/33');
		expect(list.check('8.8.8.8', 'ipv4')).toBe(false);
		expect(list.check('10.0.0.1', 'ipv4')).toBe(false);
	});

	it('only sends people back to this site after signing in', async () => {
		const { safeNext } = await import('./next');
		expect(safeNext('/plan?week=2')).toBe('/plan?week=2');
		expect(safeNext('//evil.example')).toBe('/');
		expect(safeNext('/\\evil.example')).toBe('/');
		expect(safeNext('https://evil.example')).toBe('/');
		expect(safeNext(null)).toBe('/');
	});
});
