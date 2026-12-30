import { get } from './db';
import { ldapConfig, oidcConfig } from './sso';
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
