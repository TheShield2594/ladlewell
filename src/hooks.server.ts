import { redirect, type Handle } from '@sveltejs/kit';
import { mayOpenSettings, SESSION_COOKIE, userCount, userFromSession, userFromToken } from '$lib/server/auth';
import { startScheduler } from '$lib/server/scheduler';
import { fromAcceptLanguage, isLocale } from '$lib/i18n/core';

const PUBLIC = ['/login', '/setup', '/auth/', '/register', '/reset/', '/forgot', '/images/', '/share/', '/ical/', '/favicon', '/logo', '/brand/', '/icons/', '/manifest', '/service-worker', '/api/docs', '/explore'];

startScheduler();

export const handle: Handle = async ({ event, resolve }) => {
	const auth = event.request.headers.get('authorization');
	const bearer = auth?.match(/^Bearer\s+(\S+)$/i)?.[1];
	event.locals.user = bearer ? userFromToken(bearer) : userFromSession(event.cookies.get(SESSION_COOKIE));
	const path = event.url.pathname;
	const isPublic = PUBLIC.some((p) => path.startsWith(p));
	if (!event.locals.user && !isPublic) {
		if (path.startsWith('/api/') || bearer) return new Response(JSON.stringify({ error: bearer ? 'Invalid token' : 'Not signed in' }), { status: 401, headers: { 'content-type': 'application/json' } });
		throw redirect(303, userCount() === 0 ? '/setup' : `/login?next=${encodeURIComponent(path + event.url.search)}`);
	}
	// Admin settings: the settings layout's check runs for page loads but not for form actions, so changes are refused here.
	// Household is open to people who may invite or manage their household; its actions check which.
	if (path.startsWith('/settings/') && event.request.method !== 'GET' && event.request.method !== 'HEAD' && !mayOpenSettings(event.locals.user, path)) return new Response('Only admins can change this.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
	const lang = isLocale(event.locals.user?.locale) ? event.locals.user!.locale! : fromAcceptLanguage(event.request.headers.get('accept-language'));
	event.locals.locale = lang;
	const res = await resolve(event, { transformPageChunk: ({ html }) => html.replace('<html lang="en">', `<html lang="${lang}">`) });
	res.headers.set('x-content-type-options', 'nosniff');
	res.headers.set('referrer-policy', 'same-origin');
	return res;
};
