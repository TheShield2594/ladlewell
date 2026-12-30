import type { Cookies } from '@sveltejs/kit';

/* What went wrong with a sign-in elsewhere, for the sign-in page to show once. It travels in a cookie: in the address,
   anyone could make a link that shows their own words there. */
const COOKIE = 'ladlewell_signin_error';

export function setSignInError(cookies: Cookies, message: string, secure: boolean) {
	cookies.set(COOKIE, message.slice(0, 300), { path: '/login', httpOnly: true, sameSite: 'lax', secure, maxAge: 60 });
}

export function takeSignInError(cookies: Cookies): string | null {
	const message = cookies.get(COOKIE);
	if (message) cookies.delete(COOKIE, { path: '/login' });
	return message ?? null;
}
