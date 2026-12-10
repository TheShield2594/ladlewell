import { safeNext } from '$lib/server/next';
import { error, redirect } from '@sveltejs/kit';
import { endSession, startSession } from '$lib/server/auth';
import { peerAddress, proxyAuthConfig, proxySignIn } from '$lib/server/proxy-auth';
import { SignInRefused } from '$lib/server/sso';
import { translate } from '$lib/i18n/core';

/** Sign in from the header a trusted reverse proxy sets (see README, "Reverse proxy sign-in"). */
export const GET = (event) => {
	const { url, cookies, locals, request } = event;
	if (!proxyAuthConfig()) throw error(404, translate(locals.locale, 'Reverse proxy sign-in isn’t set up on this server.'));
	const next = url.searchParams.get('next');
	const to = safeNext(next);
	let userId: string | null;
	try {
		userId = proxySignIn(peerAddress(event), request.headers);
	} catch (e) {
		if (!(e instanceof SignInRefused)) throw e;
		throw redirect(303, `/login?direct=1&error=${encodeURIComponent(e.message)}`);
	}
	if (!userId) throw redirect(303, `/login?direct=1&error=${encodeURIComponent(translate(locals.locale, 'The sign-in proxy didn’t say who you are.'))}`);
	// A session someone else had in this browser ends: the proxy now vouches for this person.
	if (locals.user && locals.user.id !== userId) endSession(cookies);
	startSession(userId, cookies, url.protocol === 'https:');
	throw redirect(303, to);
};
