import { error, redirect } from '@sveltejs/kit';
import { oidcConfig, startOidc } from '$lib/server/sso';

export const GET = async ({ url, cookies }) => {
	const c = oidcConfig();
	if (!c) throw error(404, 'Single sign-on isn’t set up on this server.');
	let start;
	try {
		start = await startOidc(c, `${url.origin}/auth/oidc/callback`);
	} catch (e) {
		console.error('oidc:', (e as Error).message);
		throw redirect(303, `/login?direct=1&error=${encodeURIComponent(`Couldn’t reach ${c.providerName}. Try again, or sign in with a password.`)}`);
	}
	const next = url.searchParams.get('next');
	cookies.set('lw_oidc', JSON.stringify({ state: start.state, nonce: start.nonce, verifier: start.verifier, next: next?.startsWith('/') && !next.startsWith('//') ? next : '/' }), {
		path: '/auth/oidc',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: 600
	});
	throw redirect(303, start.url);
};
