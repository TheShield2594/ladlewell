import { endSession } from '$lib/server/auth';
import { proxyAuthConfig } from '$lib/server/proxy-auth';

export const POST = ({ cookies }) => {
	endSession(cookies);
	// Behind a sign-in proxy its header would sign you straight back in, so sign out there too.
	const location = proxyAuthConfig()?.logoutUrl ?? '/login';
	// Clear-Site-Data empties the offline page cache so the next person on this device can't see it
	return new Response(null, { status: 303, headers: { location, 'clear-site-data': '"cache"' } });
};
