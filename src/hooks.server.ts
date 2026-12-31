import { ACCOUNT_HEADER } from '$lib/sw-cache';
import { env } from '$lib/server/json';
import { redirect, type Handle } from '@sveltejs/kit';
import { bearerOf, currentUser, endSession, mayOpenSettings, SESSION_COOKIE, startSession, userCount, userFromSession } from '$lib/server/auth';
import { peerAddress, proxyAuthConfig, proxyIdentity, proxySignIn } from '$lib/server/proxy-auth';
import { get } from '$lib/server/db';
import { SignInRefused } from '$lib/server/sso';
import { failInterruptedImports } from '$lib/server/importers';
import { announceSetupCode } from '$lib/server/setup-code';
import { startScheduler } from '$lib/server/scheduler';
import { fromAcceptLanguage, isLocale } from '$lib/i18n/core';
import { compress } from '$lib/server/compress';
import { ANONYMOUS_BODY_LIMIT, IMPORT_LIMIT, limitBody, MEMBER_BODY_LIMIT, UPLOAD_LIMIT } from '$lib/server/body-limit';

const PUBLIC = ['/welcome', '/login', '/setup', '/auth/', '/register', '/reset/', '/forgot', '/images/', '/share/', '/ical/', '/favicon', '/logo', '/brand/', '/icons/', '/manifest', '/service-worker', '/api/docs', '/explore', '/healthz', '/offline'];

/** Whole libraries and backups: read as they arrive, not kept in memory first. */
const UPLOADS = ['/import', '/settings/backups', '/settings/backups/restore'];

failInterruptedImports();
startScheduler();
announceSetupCode();

export const handle: Handle = async ({ event, resolve }) => {
	const bearer = bearerOf(event.request);
	event.locals.user = currentUser(event.request, event.cookies);
	const path = event.url.pathname;
	const writes = event.request.method !== 'GET' && event.request.method !== 'HEAD';
	// SvelteKit refuses other sites' forms. This is for requests that aren't forms: with a sign-in proxy there's no
	// cookie of ours that a browser would hold back.
	const from = event.request.headers.get('sec-fetch-site');
	if (writes && !bearer && (from === 'cross-site' || from === 'same-site')) return new Response('Cross-site requests are forbidden', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
	// Sign-out always runs, so someone the proxy now refuses can still sign out.
	if (!path.startsWith('/auth/reverse-proxy') && path !== '/logout') {
		const refused = bearer ? proxyRefusal(event) : proxySession(event);
		if (refused) return new Response(refused, { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
	}
	// Without an account, only small forms: see body-limit.ts.
	if (!event.locals.user) {
		const limited = limitBody(event.request, ANONYMOUS_BODY_LIMIT);
		if (!limited) return new Response('Request too large', { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8' } });
		event.request = limited;
	}
	const route = event.route.id?.replace(/\/\([^)]*\)/g, '') ?? '';
	if (event.locals.user && writes) {
		const upload = UPLOADS.includes(route);
		const limited = limitBody(event.request, route === '/import' ? IMPORT_LIMIT : upload ? UPLOAD_LIMIT : MEMBER_BODY_LIMIT);
		if (!limited) return new Response('Request too large', { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8' } });
		// All of it first, then who sent it and what they may do: a request held open would otherwise still count as
		// from someone who was an admin, or changeable for a recipe that wasn't locked, when it started. The uploads
		// that are too large for that check again themselves.
		if (upload) event.request = limited;
		else if (limited.body) {
			const body = await limited.arrayBuffer();
			event.request = new Request(event.request.url, { method: event.request.method, headers: event.request.headers, body });
			event.locals.user = currentUser(event.request, event.cookies);
		}
	}
	const isPublic = PUBLIC.some((p) => path.startsWith(p));
	if (!event.locals.user && !isPublic) {
		if (path.startsWith('/api/') || bearer) return new Response(JSON.stringify({ error: bearer ? 'Invalid token' : 'Not signed in' }), { status: 401, headers: { 'content-type': 'application/json' } });
		if (userCount() === 0) throw redirect(303, '/setup');
		// The bare front door shows what Ladlewell is; any deeper link goes straight to sign-in.
		// Signing in hides that a link came from another site, so that is noted for the page that asks.
		const wait = path === '/r/new' && from !== 'none' && from !== 'same-origin' ? (event.url.search ? '&wait=1' : '?wait=1') : '';
		throw redirect(303, path === '/' && !event.url.search ? '/welcome' : `/login?next=${encodeURIComponent(path + event.url.search + wait)}`);
	}
	// Admin settings: the settings layout's check runs neither for form actions nor for data requests that say they
	// already have the layout, so both are refused here. This goes by the matched route, not the address as typed:
	// "/%73ettings/site" is the same page. Household is open to people who may invite or manage; its actions check which.
	const guarded = event.isDataRequest || writes;
	if (route.startsWith('/settings/') && guarded && !mayOpenSettings(event.locals.user, route)) return new Response(JSON.stringify({ message: 'Only admins can change this.' }), { status: 403, headers: { 'content-type': 'application/json' } });
	// An API token is for recipes and lists, not for the account it belongs to: with it, no one makes more of them.
	if (bearer && writes && (route === '/settings' || route === '/settings/household')) return new Response(JSON.stringify({ message: 'API tokens can’t change accounts.' }), { status: 403, headers: { 'content-type': 'application/json' } });
	const lang = isLocale(event.locals.user?.locale) ? event.locals.user!.locale! : fromAcceptLanguage(event.request.headers.get('accept-language'));
	event.locals.locale = lang;
	const res = await resolve(event, { transformPageChunk: ({ html }) => html.replace('<html lang="en">', `<html lang="${lang}">`) });
	res.headers.set('x-content-type-options', 'nosniff');
	res.headers.set('referrer-policy', 'same-origin');
	// A sign-in proxy can change who is here without this browser hearing of it: this tells the service worker.
	if (proxyAuthConfig()) res.headers.set(ACCOUNT_HEADER, event.locals.user?.id ?? 'none');
	if (!res.headers.has('content-security-policy')) res.headers.set('content-security-policy', `frame-ancestors ${env('FRAME_ANCESTORS') ?? "'self'"}`);
	return compress(event.request, res);
};

/** With an API token the proxy's header doesn't say who it is, but someone the proxy refuses stays out, token or not. */
function proxyRefusal(event: Parameters<Handle>[0]['event']): string | null {
	const c = proxyAuthConfig();
	try {
		if (c) proxyIdentity(c, peerAddress(event), event.request.headers);
		return null;
	} catch (e) {
		if (e instanceof SignInRefused) return e.message;
		throw e;
	}
}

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
