import { BlockList, isIP } from 'node:net';
import { accountFor, endProviderAccess, SignInRefused, type ExternalIdentity } from './sso';
import { env, envFlag } from './json';

/* Sign-in from a header set by a trusted reverse proxy (Authelia, Authentik's proxy outpost,
   oauth2-proxy, Cloudflare Access…). The header is only believed when the request comes
   straight from one of the configured proxy addresses. */

export interface ProxyAuthConfig {
	userHeader: string;
	emailHeader: string;
	nameHeader: string;
	groupsHeader: string;
	userGroup: string | undefined;
	adminGroup: string | undefined;
	signup: boolean;
	trusted: BlockList;
	logoutUrl: string | undefined;
}

/** Parse "10.0.0.1, 172.16.0.0/12, ::1" into a list of addresses and ranges. Bad entries are skipped. */
export function trustedList(spec: string): BlockList {
	const list = new BlockList();
	for (const raw of spec.split(/[\s,]+/).filter(Boolean)) {
		const m = raw.match(/^([^/]+)(?:\/(\d{1,3}))?$/);
		const [addr, bits] = m ? [m[1], m[2]] : [raw, ''];
		const type = isIP(addr) === 6 ? 'ipv6' : isIP(addr) === 4 ? 'ipv4' : null;
		if (!type || !m) {
			console.warn(`reverse proxy auth: "${raw}" isn't an address or range; ignored`);
			continue;
		}
		if (bits === undefined) list.addAddress(addr, type);
		else {
			const n = Number(bits);
			if (Number.isInteger(n) && n >= 0 && n <= (type === 'ipv4' ? 32 : 128)) list.addSubnet(addr, n, type);
			else console.warn(`reverse proxy auth: "${raw}" has a bad prefix length; ignored`);
		}
	}
	return list;
}

let cached: { key: string; value: ProxyAuthConfig | null } | null = null;

export function proxyAuthConfig(): ProxyAuthConfig | null {
	const trustedSpec = env('REVERSE_PROXY_TRUSTED_PROXIES');
	const enabled = envFlag('REVERSE_PROXY_AUTH_ENABLED', !!trustedSpec);
	const key = [enabled, trustedSpec, env('REVERSE_PROXY_USER_HEADER'), env('REVERSE_PROXY_EMAIL_HEADER'), env('REVERSE_PROXY_NAME_HEADER'), env('REVERSE_PROXY_GROUPS_HEADER'), env('REVERSE_PROXY_USER_GROUP'), env('REVERSE_PROXY_ADMIN_GROUP'), env('REVERSE_PROXY_SIGNUP_ENABLED'), env('REVERSE_PROXY_LOGOUT_URL')].join('\n');
	if (cached?.key === key) return cached.value;
	let value: ProxyAuthConfig | null = null;
	// Without trusted addresses anyone could send the header, so it stays off.
	if (enabled && trustedSpec) {
		value = {
			userHeader: (env('REVERSE_PROXY_USER_HEADER') ?? 'Remote-User').toLowerCase(),
			emailHeader: (env('REVERSE_PROXY_EMAIL_HEADER') ?? 'Remote-Email').toLowerCase(),
			nameHeader: (env('REVERSE_PROXY_NAME_HEADER') ?? 'Remote-Name').toLowerCase(),
			groupsHeader: (env('REVERSE_PROXY_GROUPS_HEADER') ?? 'Remote-Groups').toLowerCase(),
			userGroup: env('REVERSE_PROXY_USER_GROUP'),
			adminGroup: env('REVERSE_PROXY_ADMIN_GROUP'),
			signup: envFlag('REVERSE_PROXY_SIGNUP_ENABLED', true),
			trusted: trustedList(trustedSpec),
			logoutUrl: env('REVERSE_PROXY_LOGOUT_URL')
		};
	} else if (enabled) console.warn('reverse proxy auth: set REVERSE_PROXY_TRUSTED_PROXIES to turn it on');
	cached = { key, value };
	return value;
}

/** Whether a peer address (the TCP connection's, not a forwarded one) is a trusted proxy. */
export function fromTrustedProxy(c: ProxyAuthConfig, peer: string | null | undefined): boolean {
	if (!peer) return false;
	const addr = peer.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '').replace(/%.*$/, '');
	const type = isIP(addr);
	if (!type) return false;
	return c.trusted.check(addr, type === 6 ? 'ipv6' : 'ipv4');
}

/**
 * The person a trusted proxy vouches for, or null when there's no proxy sign-in to do
 * (not set up, not from a trusted proxy, or no user header).
 */
export function proxyIdentity(c: ProxyAuthConfig, peer: string | null | undefined, headers: Headers): ExternalIdentity | null {
	if (!fromTrustedProxy(c, peer)) return null;
	const user = headers.get(c.userHeader)?.trim();
	if (!user) return null;
	const email = headers.get(c.emailHeader)?.trim() || (/^[^@\s]+@[^@\s]+$/.test(user) ? user : null);
	const groups = (headers.get(c.groupsHeader) ?? '').split(/[,;|]/).map((g) => g.trim()).filter(Boolean);
	if (c.userGroup && !groups.includes(c.userGroup) && !(c.adminGroup && groups.includes(c.adminGroup))) {
		endProviderAccess('proxy', user);
		throw new SignInRefused('You’re not in the group that may use Ladlewell.');
	}
	return {
		provider: 'proxy',
		subject: user,
		email,
		// A user name that looks like an email may only be a name.
		emailIs: headers.get(c.emailHeader)?.trim() ? 'proven' : 'assumed',
		name: headers.get(c.nameHeader)?.trim() || null,
		admin: c.adminGroup ? groups.includes(c.adminGroup) : null,
		username: email && user === email ? null : user
	};
}

/** The TCP peer's address: the proxy itself, never a forwarded-for header (adapter-node passes the request as platform.req). */
export function peerAddress(event: { platform?: unknown; getClientAddress: () => string }): string | null {
	const req = (event.platform as { req?: { socket?: { remoteAddress?: string } } } | undefined)?.req;
	if (req) return req.socket?.remoteAddress ?? null;
	try {
		return event.getClientAddress();
	} catch {
		return null;
	}
}

/** Sign in from the proxy's headers: the account id, or null when the request carries no proxy sign-in. */
export function proxySignIn(peer: string | null | undefined, headers: Headers): string | null {
	const c = proxyAuthConfig();
	if (!c) return null;
	const who = proxyIdentity(c, peer, headers);
	return who ? accountFor(who, c.signup) : null;
}
