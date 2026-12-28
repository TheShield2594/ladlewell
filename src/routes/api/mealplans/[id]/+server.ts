import { error } from '@sveltejs/kit';
import { removeMeal, removeMealSeries } from '$lib/server/mealplan';

export const DELETE = ({ params, locals, url }) => {
	const hid = locals.user!.householdId;
	const removed = url.searchParams.get('later') === 'true' ? removeMealSeries(hid, params.id).length > 0 : removeMeal(hid, params.id);
	if (!removed) throw error(404);
	return new Response(null, { status: 204 });
};
