import { error } from '@sveltejs/kit';
import { run } from '$lib/server/db';

export const DELETE = ({ params, locals }) => {
	if (!run('DELETE FROM meal_plan WHERE id = ? AND household_id = ?', params.id, locals.user!.householdId).changes) throw error(404);
	return new Response(null, { status: 204 });
};
