import { redirect, type Handle } from '@sveltejs/kit';
import { endSession, mayOpenSettings, SESSION_COOKIE, startSession, userCount, userFromSession, userFromToken } from '$lib/server/auth';
import { peerAddress, proxyAuthConfig, proxyIdentity, proxySignIn } from '$lib/server/proxy-auth';
import { get } from '$lib/server/db';
import { SignInRefused } from '$lib/server/sso';
import { failInterruptedImports } from '$lib/server/importers';
import { startScheduler } from '$lib/server/scheduler';
import { fromAcceptLanguage, isLocale } from '$lib/i18n/core';
import { compress } from '$lib/server/compress';
import { ANONYMOUS_BODY_LIMIT, limitBody } from '$lib/server/body-limit';

const PUBLIC = ['/welcome', '/login', '/setup', '/auth/', '/register', '/reset/', '/forgot', '/images/', '/share/', '/ical/', '/favicon', '/logo', '/brand/', '/icons/', '/manifest', '/service-worker', '/api/docs', '/explore', '/healthz', '/offline'];

failInterruptedImports();
startScheduler();

export const handle: Handle = async ({ event, resolve }) => {
	const auth = event.request.headers.get('authorization');
	const bearer = auth?.match(/^Bearer\s+(\S+)$/i)?.[1];
	event.locals.user = bearer ? userFromToken(bearer) : userFromSession(event.cookies.get(SESSION_COOKIE));
	const path = event.url.pathname;
	// Sign-out always runs, so someone the proxy now refuses can still sign out.
	if (!bearer && !path.startsWith('/auth/reverse-proxy') && path !== '/logout') {
		const refused = proxySession(event);
		if (refused) return new Response(refused, { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
	}
	// Without an account, only small forms: see body-limit.ts.
	if (!event.locals.user) {
		const limited = limitBody(event.request, ANONYMOUS_BODY_LIMIT);
		if (!limited) return new Response('Request too large', { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8' } });
		event.request = limited;
	}
	const isPublic = PUBLIC.some((p) => path.startsWith(p));
	if (!event.locals.user && !isPublic) {
		if (path.startsWith('/api/') || bearer) return new Response(JSON.stringify({ error: bearer ? 'Invalid token' : 'Not signed in' }), { status: 401, headers: { 'content-type': 'application/json' } });
		if (userCount() === 0) throw redirect(303, '/setup');
		// The bare front door shows what Ladlewell is; any deeper link goes straight to sign-in.
		throw redirect(303, path === '/' && !event.url.search ? '/welcome' : `/login?next=${encodeURIComponent(path + event.url.search)}`);
	}
	// Admin settings: the settings layout's check runs neither for form actions nor for data requests that say they
	// already have the layout, so both are refused here. This goes by the matched route, not the address as typed:
	// "/%73ettings/site" is the same page. Household is open to people who may invite or manage; its actions check which.
	const route = event.route.id?.replace(/\/\([^)]*\)/g, '') ?? '';
	const guarded = event.isDataRequest || (event.request.method !== 'GET' && event.request.method !== 'HEAD');
	if (route.startsWith('/settings/') && guarded && !mayOpenSettings(event.locals.user, route)) return new Response(JSON.stringify({ message: 'Only admins can change this.' }), { status: 403, headers: { 'content-type': 'application/json' } });
	const lang = isLocale(event.locals.user?.locale) ? event.locals.user!.locale! : fromAcceptLanguage(event.request.headers.get('accept-language'));
	event.locals.locale = lang;
	const res = await resolve(event, { transformPageChunk: ({ html }) => html.replace('<html lang="en">', `<html lang="${lang}">`) });
	res.headers.set('x-content-type-options', 'nosniff');
	res.headers.set('referrer-policy', 'same-origin');
	return compress(event.request, res);
};

/**
 * Behind a trusted sign-in proxy, its header decides who is signed in: a new session when there's
 * none, and a fresh one when the proxy now vouches for someone else. Returns a refusal message, if any.
 */
function proxySession(event: Parameters<Handle>[0]['event']): string | null {
	const c = proxyAuthConfig();
	if (!c) return null;
	const peer = peerAddress(event);
	try {
		const who = proxyIdentity(c, peer, event.request.headers);
		if (!who) return null;
		if (event.locals.user) {
			const linked = get<{ id: string }>("SELECT id FROM users WHERE auth_provider = 'proxy' AND auth_subject = ?", who.subject);
			if (linked?.id === event.locals.user.id) {
				// Same person: still apply a change of admin group right away.
				if (who.admin !== null && who.admin !== event.locals.user.isAdmin) {
					proxySignIn(peer, event.request.headers);
					event.locals.user = userFromSession(event.cookies.get(SESSION_COOKIE));
				}
				return null;
			}
			endSession(event.cookies);
		}
		const userId = proxySignIn(peer, event.request.headers);
		if (!userId) return null;
		event.locals.user = userFromSession(startSession(userId, event.cookies, event.url.protocol === 'https:'));
		return null;
	} catch (e) {
		if (e instanceof SignInRefused) {
			if (event.locals.user) endSession(event.cookies);
			event.locals.user = null;
			return e.message;
		}
		throw e;
	}
}
