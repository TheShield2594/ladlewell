import { error, json } from '@sveltejs/kit';
import { prompts } from '$lib/server/ai';

export const GET = ({ locals }) => {
	if (!locals.user?.isAdmin) throw error(403, 'Only admins can see AI prompts.');
	return json(prompts());
};
