import { endSession } from '$lib/server/auth';

export const POST = ({ cookies }) => {
	endSession(cookies);
	// Clear-Site-Data empties the offline page cache so the next person on this device can't see it
	return new Response(null, { status: 303, headers: { location: '/login', 'clear-site-data': '"cache"' } });
};
