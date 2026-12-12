import { error } from '@sveltejs/kit';
import { removeMeal } from '$lib/server/mealplan';

export const DELETE = ({ params, locals }) => {
	if (!removeMeal(locals.user!.householdId, params.id)) throw error(404);
	return new Response(null, { status: 204 });
};
