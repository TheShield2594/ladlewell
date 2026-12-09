import { redirect, type Handle } from '@sveltejs/kit';
import { SESSION_COOKIE, userCount, userFromSession } from '$lib/server/auth';

const PUBLIC = ['/login', '/setup', '/images/', '/share/', '/favicon', '/logo', '/manifest'];

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = userFromSession(event.cookies.get(SESSION_COOKIE));
	const path = event.url.pathname;
	const isPublic = PUBLIC.some((p) => path.startsWith(p));
	if (!event.locals.user && !isPublic) {
		if (path.startsWith('/api/')) return new Response(JSON.stringify({ error: 'Not signed in' }), { status: 401 });
		throw redirect(303, userCount() === 0 ? '/setup' : `/login?next=${encodeURIComponent(path + event.url.search)}`);
	}
	const res = await resolve(event);
	res.headers.set('x-content-type-options', 'nosniff');
	res.headers.set('referrer-policy', 'same-origin');
	return res;
};
