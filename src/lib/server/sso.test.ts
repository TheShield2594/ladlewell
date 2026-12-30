import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

vi.mock('./db', () => ({ get: () => undefined, run: () => {} }));
vi.mock('./auth', () => ({ createUser: () => 'new-user', userCount: () => 1 }));
vi.mock('./settings', () => ({ siteSettings: () => ({ allowSignup: false }) }));

// A fake directory for the LDAP tests: one person, "sam", password "pw", in the admins group.
const ldapLog: string[] = [];
vi.mock('ldapts', () => ({
	Client: class {
		async bind(dn: string, pw: string) {
			ldapLog.push(`bind ${dn}`);
			if (dn === 'cn=reader,dc=x' && pw === 'readerpw') return;
			if (dn === 'uid=sam,ou=people,dc=x' && pw === 'pw') return;
			throw new Error('invalid credentials');
		}
		async search(base: string, o: { filter: string; scope: string }) {
			ldapLog.push(`search ${base} ${o.filter}`);
			if (o.scope === 'base') return { searchEntries: o.filter.includes('admins') ? [{ dn: base }] : [] };
			if (/\(uid=sam\)|\(mail=sam@x\.test\)/.test(o.filter)) return { searchEntries: [{ dn: 'uid=sam,ou=people,dc=x', uid: 'sam', mail: 'sam@x.test', name: 'Sam Ladle' }] };
			return { searchEntries: [] };
		}
		async startTLS() {}
		async unbind() {}
	}
}));

const sso = await import('./sso');

// ---------- a fake OpenID provider ----------
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
let base = '';
let server: http.Server;
let nextClaims: Record<string, unknown> = {};
let nextAlg: 'RS256' | 'ES256' = 'RS256';
let lastTokenRequest: { body: URLSearchParams; auth?: string } | null = null;

function jwt(claims: Record<string, unknown>, alg = nextAlg, key: KeyObject = alg === 'RS256' ? rsa.privateKey : ec.privateKey, kid = alg) {
	const h = Buffer.from(JSON.stringify({ alg, kid, typ: 'JWT' })).toString('base64url');
	const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
	const s = sign('sha256', Buffer.from(`${h}.${p}`), alg === 'ES256' ? { key, dsaEncoding: 'ieee-p1363' } : key).toString('base64url');
	return `${h}.${p}.${s}`;
}

beforeAll(async () => {
	server = http.createServer((q, s) => {
		let body = '';
		q.on('data', (d) => (body += d));
		q.on('end', () => {
			const send = (o: unknown) => (s.setHeader('content-type', 'application/json'), s.end(JSON.stringify(o)));
			if (q.url === '/.well-known/openid-configuration')
				return send({ issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, jwks_uri: `${base}/jwks`, userinfo_endpoint: `${base}/userinfo` });
			if (q.url === '/jwks')
				return send({ keys: [{ ...rsa.publicKey.export({ format: 'jwk' }), kid: 'RS256', use: 'sig' }, { ...ec.publicKey.export({ format: 'jwk' }), kid: 'ES256', use: 'sig' }] });
			if (q.url === '/token') {
				lastTokenRequest = { body: new URLSearchParams(body), auth: q.headers.authorization };
				if (lastTokenRequest.body.get('code') !== 'good-code') return (s.statusCode = 400), send({ error: 'invalid_grant' });
				return send({ access_token: 'at', id_token: jwt(nextClaims) });
			}
			if (q.url === '/userinfo') return send({ sub: 'user-1', groups: ['cooks'] });
			s.statusCode = 404;
			s.end();
		});
	});
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	process.env.OIDC_CONFIGURATION_URL = `${base}/.well-known/openid-configuration`;
	process.env.OIDC_CLIENT_ID = 'ladlewell';
	process.env.OIDC_CLIENT_SECRET = 's3cret';
	process.env.OIDC_ADMIN_GROUP = 'admins';
	process.env.OIDC_USER_GROUP = 'cooks';
});
afterAll(() => server.close());
afterEach(() => {
	nextAlg = 'RS256';
});

const now = () => Math.floor(Date.now() / 1000);
const claims = (nonce: string, more: Record<string, unknown> = {}) => ({
	iss: base, aud: 'ladlewell', sub: 'user-1', exp: now() + 300, iat: now(), nonce, email: 'sam@x.test', name: 'Sam', groups: ['cooks', 'admins'], ...more
});

describe('OIDC', () => {
	it('builds a PKCE authorization request', async () => {
		const c = sso.oidcConfig()!;
		const start = await sso.startOidc(c, 'http://app/auth/oidc/callback');
		const u = new URL(start.url);
		expect(u.origin + u.pathname).toBe(`${base}/authorize`);
		expect(u.searchParams.get('code_challenge')).toBe(createHash('sha256').update(start.verifier).digest('base64url'));
		expect(u.searchParams.get('scope')).toBe('openid profile email groups');
		expect(u.searchParams.get('state')).toBe(start.state);
	});

	it('signs someone in with an RS256 token and maps the admin group', async () => {
		const c = sso.oidcConfig()!;
		nextClaims = claims('n1');
		const who = await sso.finishOidc(c, 'good-code', 'http://app/cb', 'verifier', 'n1');
		expect(who).toEqual({ provider: 'oidc', subject: 'user-1', issuer: base, email: 'sam@x.test', emailIs: 'unproven', name: 'Sam', admin: true, username: null });
		// Whether the email is surely theirs: only when the provider says it checked it, or the server doesn't ask.
		const emailIs = async (more: Record<string, unknown>, config = c) => {
			nextClaims = claims('n1', more);
			return (await sso.finishOidc(config, 'good-code', 'http://app/cb', 'verifier', 'n1')).emailIs;
		};
		expect(await emailIs({ email_verified: true })).toBe('proven');
		expect(await emailIs({ email_verified: 'true' })).toBe('proven');
		expect(await emailIs({ email: undefined, preferred_username: 'boss@x.test', email_verified: true })).toBe('unproven');
		expect(await emailIs({}, { ...c, requireVerifiedEmail: false })).toBe('assumed');
		await expect(emailIs({ email_verified: 'false' })).rejects.toThrow('Verify your email');
		nextClaims = claims('n1');
		await sso.finishOidc(c, 'good-code', 'http://app/cb', 'verifier', 'n1');
		expect(lastTokenRequest!.body.get('code_verifier')).toBe('verifier');
		expect(lastTokenRequest!.auth).toBe('Basic ' + Buffer.from('ladlewell:s3cret').toString('base64'));
	});

	it('accepts ES256 and fills groups from userinfo', async () => {
		const c = sso.oidcConfig()!;
		nextAlg = 'ES256';
		nextClaims = claims('n2', { groups: undefined });
		const who = await sso.finishOidc(c, 'good-code', 'http://app/cb', 'v', 'n2');
		expect(who.admin).toBe(false);
	});

	it('refuses people outside the user group', async () => {
		const c = sso.oidcConfig()!;
		nextClaims = claims('n3', { groups: ['strangers'], sub: 'user-2' });
		await expect(sso.finishOidc(c, 'good-code', 'http://app/cb', 'v', 'n3')).rejects.toThrow(/group allowed/);
	});

	it.each([
		['a different audience', { aud: 'someone-else' }, /different app/],
		['an old token', { exp: now() - 3600 }, /expired/],
		['another issuer', { iss: 'https://evil.test' }, /different issuer/]
	])('rejects %s', async (_, more, msg) => {
		const c = sso.oidcConfig()!;
		const d = await sso.discover(c);
		await expect(sso.verifyIdToken(jwt(claims('n', more)), c, d, 'n')).rejects.toThrow(msg);
	});

	it('rejects a wrong nonce and a tampered or foreign-signed token', async () => {
		const c = sso.oidcConfig()!;
		const d = await sso.discover(c);
		await expect(sso.verifyIdToken(jwt(claims('n')), c, d, 'other')).rejects.toThrow(/doesn’t match/);
		const [h, , s] = jwt(claims('n')).split('.');
		const forged = Buffer.from(JSON.stringify(claims('n', { sub: 'admin' }))).toString('base64url');
		await expect(sso.verifyIdToken(`${h}.${forged}.${s}`, c, d, 'n')).rejects.toThrow(/signature/);
		const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
		await expect(sso.verifyIdToken(jwt(claims('n'), 'RS256', stranger), c, d, 'n')).rejects.toThrow(/signature/);
		const none = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url') + '.' + Buffer.from(JSON.stringify(claims('n'))).toString('base64url') + '.';
		await expect(sso.verifyIdToken(none, c, d, 'n')).rejects.toThrow();
	});

	it('reports a refused code', async () => {
		const c = sso.oidcConfig()!;
		await expect(sso.finishOidc(c, 'bad-code', 'http://app/cb', 'v', 'n')).rejects.toThrow(/invalid_grant/);
	});
});

describe('LDAP', () => {
	const cfg = { url: 'ldap://dir', insecure: false, caFile: undefined, startTls: false, baseDn: 'dc=x', queryBind: 'cn=reader,dc=x', queryPassword: 'readerpw', userFilter: '(objectClass=person)', adminFilter: 'memberOf=cn=admins,dc=x', idAttr: 'uid', mailAttr: 'mail', nameAttr: 'name' };

	it('binds as the person and checks the admin filter', async () => {
		ldapLog.length = 0;
		const who = await sso.ldapSignIn(cfg, 'sam', 'pw');
		expect(who).toEqual({ provider: 'ldap', subject: 'sam', email: 'sam@x.test', emailIs: 'assumed', name: 'Sam Ladle', admin: true, username: 'sam' });
		expect(ldapLog).toContain('bind uid=sam,ou=people,dc=x');
		expect(ldapLog.find((l) => l.startsWith('search dc=x'))).toBe('search dc=x (&(|(uid=sam)(mail=sam))(objectClass=person))');
	});

	it('finds people by email too', async () => {
		expect((await sso.ldapSignIn(cfg, 'sam@x.test', 'pw'))?.subject).toBe('sam');
	});

	it('returns null for a wrong password, an unknown user or an empty password', async () => {
		expect(await sso.ldapSignIn(cfg, 'sam', 'nope')).toBeNull();
		expect(await sso.ldapSignIn(cfg, 'nobody', 'pw')).toBeNull();
		expect(await sso.ldapSignIn(cfg, 'sam', '')).toBeNull();
	});

	it('escapes filter characters', () => {
		expect(sso.escapeFilter('*)(uid=*')).toBe('\\2a\\29\\28uid=\\2a');
	});
});
