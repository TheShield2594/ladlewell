import { error } from '@sveltejs/kit';
import { mayOpenSettings } from '$lib/server/auth';

export const load = ({ locals, url }) => {
	if (!mayOpenSettings(locals.user, url.pathname)) throw error(403, 'Only admins can change this.');
	return {};
};
