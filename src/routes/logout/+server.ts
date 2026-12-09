import { redirect } from '@sveltejs/kit';
import { endSession } from '$lib/server/auth';
export const POST = ({ cookies }) => {
	endSession(cookies);
	throw redirect(303, '/login');
};
