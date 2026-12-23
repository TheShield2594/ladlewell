import { error } from '@sveltejs/kit';
import { removeMeal, removeMealSeries } from '$lib/server/mealplan';

export const DELETE = ({ params, locals, url }) => {
	const remove = url.searchParams.get('later') === 'true' ? removeMealSeries : removeMeal;
	if (!remove(locals.user!.householdId, params.id)) throw error(404);
	return new Response(null, { status: 204 });
};
