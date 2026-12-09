import { error } from '@sveltejs/kit';

export const load = ({ locals, url }) => {
	if (url.pathname !== '/settings' && !locals.user!.isAdmin) throw error(403, 'Only admins can change this.');
	return {};
};
