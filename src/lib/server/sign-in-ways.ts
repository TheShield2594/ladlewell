import { get } from './db';
import { ldapConfig, oidcConfig, ssoSessionDays } from './sso';
import { proxyAuthConfig } from './proxy-auth';

/**
 * Whether an account may sign in with a password kept here. One that belongs to a sign-in provider may not while that
 * provider is set up: it decides who still gets in. Admins may, for when the provider is down.
 */
export function localPasswordAllowed(u: { auth_provider: string | null; is_admin: number }): boolean {
	if (!u.auth_provider || u.is_admin) return true;
	if (u.auth_provider === 'oidc') return !oidcConfig();
	if (u.auth_provider === 'ldap') return !ldapConfig();
	return !proxyAuthConfig();
}

export function mayHavePassword(userId: string): boolean {
	const u = get<{ auth_provider: string | null; is_admin: number }>('SELECT auth_provider, is_admin FROM users WHERE id = ?', userId);
	return !!u && localPasswordAllowed(u);
}

/**
 * Whether an account's API tokens work now. OpenID Connect never says that someone has left, so theirs stop when they
 * haven't signed in there for as long as a session lasts, and work again once they have. A directory is asked every
 * hour, and a sign-in proxy with each request.
 */
export function tokensAllowed(u: { auth_provider: string | null; provider_seen_at: number | null }, now = Date.now()): boolean {
	if (u.auth_provider !== 'oidc' || !oidcConfig()) return true;
	return now - (u.provider_seen_at ?? 0) < ssoSessionDays() * 86400_000;
}

/** How many days after a sign-in someone's API tokens work, or null when they don't depend on it. */
export const tokenDays = (userId: string): number | null =>
	oidcConfig() && get("SELECT 1 FROM users WHERE id = ? AND auth_provider = 'oidc'", userId) ? ssoSessionDays() : null;
