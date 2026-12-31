import { constants, createHash, createPublicKey, randomBytes, verify as verifySig, type JsonWebKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { all, get, run } from './db';
import { env, envFlag } from './json';
import { createUser, userCount } from './auth';
import { endLocalAccess } from './accounts';

/* Sign-in with an identity provider (OIDC) or a directory (LDAP).
   Settings use the same environment variable names as Mealie, so an existing setup carries over. */

// ---------- shared ----------

export interface ExternalIdentity {
	provider: 'oidc' | 'ldap' | 'proxy';
	subject: string;
	/** Which OpenID provider: another one may give the same subject to someone else */
	issuer?: string;
	email: string | null;
	/**
	 * How sure it is that the email is theirs: 'proven' by the provider (the default), 'assumed' because the server is
	 * set not to ask for proof or people may be able to edit it (a directory), or 'unproven'.
	 */
	emailIs?: 'proven' | 'assumed' | 'unproven';
	name: string | null;
	admin: boolean | null; // null = the provider says nothing about admin rights
	/** The provider's login name, used as the Ladlewell user name when it's free */
	username?: string | null;
}

export class SignInRefused extends Error {}

/**
 * Find the account for an outside identity: first by provider+subject, then by email (linking it, when the email is
 * surely theirs), otherwise create one when sign-up through the provider is allowed.
 */
export function accountFor(id: ExternalIdentity, allowSignup: boolean): string {
	const userId = findOrMake(id, allowSignup);
	if (id.provider === 'oidc') run('UPDATE users SET provider_seen_at = ? WHERE id = ?', Date.now(), userId);
	return userId;
}

function findOrMake(id: ExternalIdentity, allowSignup: boolean): string {
	const issuer = id.issuer ?? null;
	let user = get<{ id: string }>('SELECT id FROM users WHERE auth_provider = ? AND auth_subject = ? AND (auth_issuer IS NULL OR auth_issuer IS ?)', id.provider, id.subject, issuer);
	if (user && issuer) run('UPDATE users SET auth_issuer = ? WHERE id = ?', issuer, user.id);
	if (!user && id.email) {
		const known = get<{ id: string; is_admin: number; auth_provider: string | null }>('SELECT id, is_admin, auth_provider FROM users WHERE lower(email) = lower(?)', id.email);
		if (known) {
			const how = id.emailIs ?? 'proven';
			// Only a proven email moves an account from one person at a provider to another.
			if (how === 'unproven' || (how === 'assumed' && known.auth_provider === id.provider))
				throw new SignInRefused('Verify your email address with your sign-in provider first.');
			if (how === 'assumed' && known.is_admin && !id.admin)
				throw new SignInRefused('That email belongs to an admin’s account. Sign in to it with its password.');
			// Nobody ever checked the email an account was made with here, so whoever made it may be someone else: from now
			// on it opens only through the provider. An admin's account is trusted, and keeps its password for when the
			// provider is down.
			if (!known.is_admin) endLocalAccess(known.id);
			run('UPDATE users SET auth_provider = ?, auth_subject = ?, auth_issuer = ? WHERE id = ?', id.provider, id.subject, issuer, known.id);
		}
		user = known;
	}
	if (!user) {
		if (!allowSignup) throw new SignInRefused('There’s no Ladlewell account for you yet. Ask an admin to invite you.');
		if (!id.email) throw new SignInRefused('Your account has no email address, so Ladlewell can’t make an account for it.');
		// The very first account on a new server is always an admin.
		const first = userCount() === 0;
		const newId = createUser(id.email, id.name || id.email.split('@')[0], null, first || !!id.admin, 'home', { name: id.provider, subject: id.subject }, id.username);
		if (issuer) run('UPDATE users SET auth_issuer = ? WHERE id = ?', issuer, newId);
		return newId;
	}
	if (id.admin !== null) run('UPDATE users SET is_admin = ? WHERE id = ?', id.admin, user.id);
	if (id.name) run("UPDATE users SET name = ? WHERE id = ? AND (name = '' OR name = email)", id.name, user.id);
	return user.id;
}

/** The provider no longer lets someone in: end what still would, their sessions and API tokens. */
export function endProviderAccess(provider: ExternalIdentity['provider'], subject: string) {
	const u = get<{ id: string }>('SELECT id FROM users WHERE auth_provider = ? AND auth_subject = ?', provider, subject);
	if (!u) return;
	run('DELETE FROM sessions WHERE user_id = ?', u.id);
	run('DELETE FROM api_tokens WHERE user_id = ?', u.id);
}

/**
 * How long a sign-in through OpenID Connect lasts. Only signing in again asks the provider whether someone may still
 * get in, so it's shorter than with a password. Their API tokens work for as long.
 */
export const ssoSessionDays = () => Math.min(365, Math.max(1, Number(env('SSO_SESSION_DAYS')) || 14));

// ---------- OIDC ----------

export interface OidcConfig {
	discovery: string;
	clientId: string;
	clientSecret: string | undefined;
	providerName: string;
	signup: boolean;
	requireVerifiedEmail: boolean;
	userGroup: string | undefined;
	adminGroup: string | undefined;
	autoRedirect: boolean;
	userClaim: string;
	nameClaim: string;
	groupsClaim: string | undefined;
	scopes: string;
}

export function oidcConfig(): OidcConfig | null {
	if (!envFlag('OIDC_AUTH_ENABLED', !!env('OIDC_CONFIGURATION_URL'))) return null;
	const discovery = env('OIDC_CONFIGURATION_URL') ?? (env('OIDC_ISSUER') ? env('OIDC_ISSUER')!.replace(/\/+$/, '') + '/.well-known/openid-configuration' : undefined);
	const clientId = env('OIDC_CLIENT_ID');
	if (!discovery || !clientId) return null;
	const groupsClaim = env('OIDC_GROUPS_CLAIM') ?? 'groups';
	const wantsGroups = !!(env('OIDC_USER_GROUP') || env('OIDC_ADMIN_GROUP'));
	return {
		discovery,
		clientId,
		clientSecret: env('OIDC_CLIENT_SECRET'),
		providerName: env('OIDC_PROVIDER_NAME') ?? 'OAuth',
		signup: envFlag('OIDC_SIGNUP_ENABLED', true),
		requireVerifiedEmail: envFlag('OIDC_REQUIRES_EMAIL_VERIFICATION', true),
		userGroup: env('OIDC_USER_GROUP'),
		adminGroup: env('OIDC_ADMIN_GROUP'),
		autoRedirect: envFlag('OIDC_AUTO_REDIRECT'),
		userClaim: env('OIDC_USER_CLAIM') ?? 'email',
		nameClaim: env('OIDC_NAME_CLAIM') ?? 'name',
		groupsClaim,
		scopes: env('OIDC_SCOPES_OVERRIDE') ?? `openid profile email${wantsGroups && groupsClaim === 'groups' ? ' groups' : ''}`
	};
}

interface Discovery {
	issuer: string;
	authorization_endpoint: string;
	token_endpoint: string;
	jwks_uri: string;
	userinfo_endpoint?: string;
	end_session_endpoint?: string;
	token_endpoint_auth_methods_supported?: string[];
}

const cache = new Map<string, { at: number; value: unknown }>();
async function cachedJson<T>(url: string, maxAge = 3600_000, force = false): Promise<T> {
	const hit = cache.get(url);
	if (hit && !force && Date.now() - hit.at < maxAge) return hit.value as T;
	const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
	if (!res.ok) throw new Error(`${url} answered ${res.status}`);
	const value = await res.json();
	cache.set(url, { at: Date.now(), value });
	return value as T;
}
export const discover = (c: OidcConfig) => cachedJson<Discovery>(c.discovery);

const b64url = (b: Buffer) => b.toString('base64url');

export async function startOidc(c: OidcConfig, redirectUri: string) {
	const d = await discover(c);
	const state = b64url(randomBytes(18));
	const nonce = b64url(randomBytes(18));
	const verifier = b64url(randomBytes(32));
	const url = new URL(d.authorization_endpoint);
	url.search = new URLSearchParams({
		response_type: 'code',
		client_id: c.clientId,
		redirect_uri: redirectUri,
		scope: c.scopes,
		state,
		nonce,
		code_challenge: b64url(createHash('sha256').update(verifier).digest()),
		code_challenge_method: 'S256'
	}).toString();
	return { url: url.toString(), state, nonce, verifier };
}

type Claims = Record<string, unknown> & { iss?: string; aud?: string | string[]; exp?: number; iat?: number; nbf?: number; nonce?: string; sub?: string; azp?: string };

const ALGS: Record<string, { hash: string; pss?: boolean; ec?: boolean }> = {
	RS256: { hash: 'sha256' }, RS384: { hash: 'sha384' }, RS512: { hash: 'sha512' },
	PS256: { hash: 'sha256', pss: true }, PS384: { hash: 'sha384', pss: true }, PS512: { hash: 'sha512', pss: true },
	ES256: { hash: 'sha256', ec: true }, ES384: { hash: 'sha384', ec: true }, ES512: { hash: 'sha512', ec: true },
	EdDSA: { hash: '' }
};

/** Verify a signed ID token against the provider's published keys and the usual claims. */
export async function verifyIdToken(token: string, c: OidcConfig, d: Discovery, nonce: string, now = Date.now() / 1000): Promise<Claims> {
	const [h, p, s] = token.split('.');
	if (!h || !p || !s) throw new Error('The sign-in token is malformed.');
	const header = JSON.parse(Buffer.from(h, 'base64url').toString()) as { alg: string; kid?: string };
	const alg = ALGS[header.alg];
	if (!alg) throw new Error(`Unsupported token signature ${header.alg}.`);
	const pick = (keys: (JsonWebKey & { kid?: string; use?: string })[]) =>
		keys.filter((k) => (!header.kid || k.kid === header.kid) && (!k.use || k.use === 'sig'));
	let candidates = pick((await cachedJson<{ keys: (JsonWebKey & { kid?: string })[] }>(d.jwks_uri)).keys);
	if (!candidates.length) candidates = pick((await cachedJson<{ keys: (JsonWebKey & { kid?: string })[] }>(d.jwks_uri, 0, true)).keys); // keys rotated
	const data = Buffer.from(`${h}.${p}`);
	const sig = Buffer.from(s, 'base64url');
	const ok = candidates.some((jwk) => {
		try {
			const key = createPublicKey({ key: jwk, format: 'jwk' });
			return verifySig(alg.hash || null, data, alg.pss ? { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: { sha256: 32, sha384: 48, sha512: 64 }[alg.hash] } : alg.ec ? { key, dsaEncoding: 'ieee-p1363' } : key, sig);
		} catch {
			return false;
		}
	});
	if (!ok) throw new Error('The sign-in token’s signature didn’t check out.');
	const claims = JSON.parse(Buffer.from(p, 'base64url').toString()) as Claims;
	const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
	const skew = 120;
	if (claims.iss !== d.issuer) throw new Error('The sign-in token came from a different issuer.');
	if (!aud.includes(c.clientId)) throw new Error('The sign-in token was meant for a different app.');
	if (aud.length > 1 && claims.azp && claims.azp !== c.clientId) throw new Error('The sign-in token was meant for a different app.');
	if (!claims.exp || claims.exp + skew < now) throw new Error('The sign-in token has expired. Try again.');
	if (claims.nbf && claims.nbf - skew > now) throw new Error('The sign-in token isn’t valid yet. Check the server clock.');
	if (claims.nonce !== nonce) throw new Error('The sign-in token doesn’t match this sign-in. Try again.');
	return claims;
}

export async function finishOidc(c: OidcConfig, code: string, redirectUri: string, verifier: string, nonce: string): Promise<ExternalIdentity> {
	const d = await discover(c);
	const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier, client_id: c.clientId });
	const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
	if (c.clientSecret) {
		const methods = d.token_endpoint_auth_methods_supported ?? ['client_secret_basic'];
		if (methods.includes('client_secret_basic') || !methods.includes('client_secret_post'))
			headers.authorization = 'Basic ' + Buffer.from(`${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.clientSecret)}`).toString('base64');
		else body.set('client_secret', c.clientSecret);
	}
	const res = await fetch(d.token_endpoint, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
	const tokens = (await res.json().catch(() => ({}))) as { id_token?: string; access_token?: string; error?: string; error_description?: string };
	if (!res.ok || !tokens.id_token) throw new Error(`The sign-in provider refused: ${tokens.error_description ?? tokens.error ?? res.status}`);
	let claims: Claims = await verifyIdToken(tokens.id_token, c, d, nonce);
	// Some providers only put email, name or groups in the userinfo response.
	if (d.userinfo_endpoint && tokens.access_token && (!claims[c.userClaim] || !claims[c.nameClaim] || (c.groupsClaim && !claims[c.groupsClaim] && (c.userGroup || c.adminGroup)))) {
		const info = await fetch(d.userinfo_endpoint, { headers: { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json' }, signal: AbortSignal.timeout(15_000) })
			.then((r) => (r.ok ? r.json() : {}))
			.catch(() => ({}));
		if ((info as Claims).sub === claims.sub) claims = { ...info, ...claims, ...Object.fromEntries(Object.entries(info).filter(([k]) => !(k in claims))) };
	}
	const groups = c.groupsClaim ? ([] as unknown[]).concat(claims[c.groupsClaim] ?? []).map(String) : [];
	if (c.userGroup && !groups.includes(c.userGroup) && !(c.adminGroup && groups.includes(c.adminGroup))) {
		endProviderAccess('oidc', String(claims.sub));
		throw new SignInRefused('Your account isn’t in the group allowed to use Ladlewell.');
	}
	const email = typeof claims.email === 'string' ? claims.email : null;
	const verified = email ? String(claims.email_verified ?? '').toLowerCase() : '';
	if (c.requireVerifiedEmail && verified === 'false') throw new SignInRefused('Verify your email address with your sign-in provider first.');
	const login = String(claims[c.userClaim] ?? claims.preferred_username ?? '');
	return {
		provider: 'oidc',
		subject: String(claims.sub),
		issuer: d.issuer,
		email: email ?? (login.includes('@') ? login : null),
		// Some providers leave out whether they checked it, and a login name was never checked as an email.
		emailIs: verified === 'true' ? 'proven' : c.requireVerifiedEmail ? 'unproven' : 'assumed',
		name: (claims[c.nameClaim] as string) || (claims.preferred_username as string) || null,
		admin: c.adminGroup ? groups.includes(c.adminGroup) : null,
		username: login && !login.includes('@') ? login : null
	};
}

// ---------- LDAP ----------

export interface LdapConfig {
	url: string;
	insecure: boolean;
	caFile: string | undefined;
	startTls: boolean;
	baseDn: string;
	queryBind: string | undefined;
	queryPassword: string | undefined;
	userFilter: string | undefined;
	adminFilter: string | undefined;
	idAttr: string;
	mailAttr: string;
	nameAttr: string;
}

export function ldapConfig(): LdapConfig | null {
	if (!envFlag('LDAP_AUTH_ENABLED')) return null;
	const url = env('LDAP_SERVER_URL');
	const baseDn = env('LDAP_BASE_DN');
	if (!url || !baseDn) return null;
	return {
		url,
		insecure: envFlag('LDAP_TLS_INSECURE'),
		caFile: env('LDAP_TLS_CACERTFILE'),
		startTls: envFlag('LDAP_ENABLE_STARTTLS'),
		baseDn,
		queryBind: env('LDAP_QUERY_BIND'),
		queryPassword: env('LDAP_QUERY_PASSWORD'),
		userFilter: env('LDAP_USER_FILTER'),
		adminFilter: env('LDAP_ADMIN_FILTER'),
		idAttr: env('LDAP_ID_ATTRIBUTE') ?? 'uid',
		mailAttr: env('LDAP_MAIL_ATTRIBUTE') ?? 'mail',
		nameAttr: env('LDAP_NAME_ATTRIBUTE') ?? 'name'
	};
}

/** RFC 4515 escaping for a value inside a search filter. */
export const escapeFilter = (v: string) => v.replace(/[\\*()\0]/g, (ch) => '\\' + ch.charCodeAt(0).toString(16).padStart(2, '0'));
const wrap = (f: string) => (f.trim().startsWith('(') ? f.trim() : `(${f.trim()})`);
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | Buffer | undefined;
const text = (v: unknown) => {
	const x = first(v);
	return x == null ? null : Buffer.isBuffer(x) ? x.toString('utf8') : String(x);
};

async function ldapClient(c: LdapConfig) {
	const { Client } = await import('ldapts');
	return new Client({ url: c.url, tlsOptions: tlsOptions(c), timeout: 10_000, connectTimeout: 10_000 });
}
const tlsOptions = (c: LdapConfig) =>
	c.url.startsWith('ldaps:') || c.startTls ? { rejectUnauthorized: !c.insecure, ...(c.caFile ? { ca: [readFileSync(c.caFile)] } : {}) } : undefined;
type LdapClient = Awaited<ReturnType<typeof ldapClient>>;
async function ldapOpen(c: LdapConfig, client: LdapClient) {
	if (c.startTls) await client.startTLS(tlsOptions(c) ?? {});
	if (c.queryBind) await client.bind(c.queryBind, c.queryPassword ?? '');
}
const isLdapAdmin = async (c: LdapConfig, client: LdapClient, dn: string) =>
	(await client.search(dn, { scope: 'base', filter: wrap(c.adminFilter!), attributes: ['dn'] })).searchEntries.length > 0;

/**
 * Ask the directory again about everyone who signs in with it: those it no longer lists (or no longer lets in) are
 * signed out, and admin rights follow the admin filter. When it lists none of them, something else is likely wrong
 * with it, and nothing changes. Returns who was signed out.
 */
export async function recheckLdap(c: LdapConfig): Promise<string[]> {
	const people = all<{ id: string; subject: string; is_admin: number }>("SELECT id, auth_subject AS subject, is_admin FROM users WHERE auth_provider = 'ldap'");
	if (!people.length) return [];
	const client = await ldapClient(c);
	const gone: typeof people = [];
	const admins: [string, boolean][] = [];
	let found = 0;
	try {
		await ldapOpen(c, client);
		for (const p of people) {
			const who = `(${c.idAttr}=${escapeFilter(p.subject)})`;
			const { searchEntries } = await client.search(c.baseDn, { scope: 'sub', filter: c.userFilter ? `(&${who}${wrap(c.userFilter)})` : who, attributes: [c.idAttr], sizeLimit: 2 });
			if (!searchEntries.length) gone.push(p);
			else {
				found++;
				if (c.adminFilter) admins.push([p.id, await isLdapAdmin(c, client, searchEntries[0].dn)]);
			}
		}
	} finally {
		await client.unbind().catch(() => {});
	}
	if (!found) return [];
	for (const [id, admin] of admins) run('UPDATE users SET is_admin = ? WHERE id = ?', admin, id);
	for (const p of gone) endProviderAccess('ldap', p.subject);
	return gone.map((p) => p.id);
}

/**
 * Bind with the query account, look the person up by id or email, bind as them with their password,
 * then check the admin filter. Returns null when the directory doesn't know them or the password is wrong.
 */
export async function ldapSignIn(c: LdapConfig, login: string, password: string): Promise<ExternalIdentity | null> {
	if (!login || !password) return null; // an empty password would be an anonymous bind
	const client = await ldapClient(c);
	try {
		await ldapOpen(c, client);
		const who = `(|(${c.idAttr}=${escapeFilter(login)})(${c.mailAttr}=${escapeFilter(login)}))`;
		const filter = c.userFilter ? `(&${who}${wrap(c.userFilter)})` : who;
		const { searchEntries } = await client.search(c.baseDn, { scope: 'sub', filter, attributes: [c.idAttr, c.mailAttr, c.nameAttr, 'cn', 'displayName'], sizeLimit: 2 });
		if (searchEntries.length !== 1) return null;
		const entry = searchEntries[0];
		try {
			await client.bind(entry.dn, password);
		} catch {
			return null;
		}
		let admin: boolean | null = null;
		if (c.adminFilter) {
			if (c.queryBind) await client.bind(c.queryBind, c.queryPassword ?? ''); // search as the query account again
			admin = await isLdapAdmin(c, client, entry.dn);
		}
		return {
			provider: 'ldap',
			subject: text(entry[c.idAttr]) ?? entry.dn,
			email: text(entry[c.mailAttr]),
			emailIs: 'assumed',
			name: text(entry[c.nameAttr]) ?? text(entry.displayName) ?? text(entry.cn),
			admin,
			username: text(entry[c.idAttr])
		};
	} finally {
		await client.unbind().catch(() => {});
	}
}
