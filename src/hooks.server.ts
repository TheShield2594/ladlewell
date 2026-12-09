import { redirect, type Handle } from '@sveltejs/kit';
import { SESSION_COOKIE, userCount, userFromSession, userFromToken } from '$lib/server/auth';
import { startScheduler } from '$lib/server/scheduler';

const PUBLIC = ['/login', '/setup', '/auth/', '/register', '/reset/', '/forgot', '/images/', '/share/', '/ical/', '/favicon', '/logo', '/brand/', '/icons/', '/manifest', '/service-worker', '/api/docs'];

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
	const res = await resolve(event);
	res.headers.set('x-content-type-options', 'nosniff');
	res.headers.set('referrer-policy', 'same-origin');
	return res;
};
