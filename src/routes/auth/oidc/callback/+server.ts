import { error, redirect } from '@sveltejs/kit';
import { accountFor, finishOidc, oidcConfig, SignInRefused } from '$lib/server/sso';
import { startSession } from '$lib/server/auth';

export const GET = async ({ url, cookies }) => {
	const c = oidcConfig();
	if (!c) throw error(404, 'Single sign-on isn’t set up on this server.');
	const back = (msg: string) => redirect(303, `/login?direct=1&error=${encodeURIComponent(msg)}`);
	let saved: { state: string; nonce: string; verifier: string; next: string };
	try {
		saved = JSON.parse(cookies.get('lw_oidc') ?? '');
	} catch {
		throw back('That sign-in took too long or was started in another tab. Try again.');
	}
	cookies.delete('lw_oidc', { path: '/auth/oidc' });
	if (url.searchParams.get('error')) throw back(`${c.providerName} said: ${url.searchParams.get('error_description') ?? url.searchParams.get('error')}`);
	const code = url.searchParams.get('code');
	if (!code || url.searchParams.get('state') !== saved.state) throw back('That sign-in didn’t match. Try again.');
	let userId: string;
	try {
		const who = await finishOidc(c, code, `${url.origin}/auth/oidc/callback`, saved.verifier, saved.nonce);
		userId = accountFor(who, c.signup);
	} catch (e) {
		if (!(e instanceof SignInRefused)) console.error('oidc:', (e as Error).message);
		throw back(e instanceof SignInRefused ? e.message : `Signing in with ${c.providerName} failed: ${(e as Error).message}`);
	}
	startSession(userId, cookies, url.protocol === 'https:');
	throw redirect(303, saved.next || '/');
};
