import { json } from '@sveltejs/kit';
import { requireAdmin } from '$lib/server/guards';
import { prompts } from '$lib/server/ai';

export const GET = ({ locals }) => {
	requireAdmin(locals, 'Only admins can see AI prompts.');
	return json(prompts());
};
