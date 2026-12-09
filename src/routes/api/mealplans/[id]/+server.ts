import { error } from '@sveltejs/kit';
import { run } from '$lib/server/db';

export const DELETE = ({ params }) => {
	if (!run('DELETE FROM meal_plan WHERE id = ?', params.id).changes) throw error(404);
	return new Response(null, { status: 204 });
};
