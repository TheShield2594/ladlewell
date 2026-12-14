import { get } from '$lib/server/db';

/** For Docker's HEALTHCHECK and uptime monitors: 200 when the server answers and its database reads. No sign-in, no details. */
export const GET = () => {
	try {
		get('SELECT 1');
		return new Response('ok', { headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
	} catch {
		return new Response('database unavailable', { status: 503, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
	}
};
