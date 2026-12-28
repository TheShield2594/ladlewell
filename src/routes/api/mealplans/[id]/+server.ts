import { error, json } from '@sveltejs/kit';
import { MEALS } from '$lib/types';
import { dayField, nameField, numberField, readBody, textField } from '$lib/server/api-body';
import { isMeal, mealJson, plannedMeal, removeMeal, removeMealSeries, updateMeal } from '$lib/server/mealplan';

export const DELETE = ({ params, locals, url }) => {
	const hid = locals.user!.householdId;
	const removed = url.searchParams.get('later') === 'true' ? removeMealSeries(hid, params.id).length > 0 : removeMeal(hid, params.id);
	if (!removed) throw error(404);
	return new Response(null, { status: 204 });
};

/** PUT {"date": "2026-12-25", "meal": "lunch", "scale": 2, "note": "…"}: move or change a planned meal. Fields you leave out keep their values. */
export const PUT = async ({ params, request, locals }) => {
	const hid = locals.user!.householdId;
	const b = await readBody(request);
	const meal = b.meal ?? undefined;
	if (meal !== undefined && !isMeal(meal)) throw error(400, `meal is one of ${MEALS.join(', ')}`);
	const patch = {
		date: dayField(b, 'date') ?? undefined, meal, note: textField(b, 'note'), title: nameField(b, 'title'),
		scale: numberField(b, 'scale', (n) => n > 0, 'more than 0') ?? undefined
	};
	if (!updateMeal(hid, params.id, patch)) throw error(404);
	return json(mealJson(plannedMeal(hid, params.id)!));
};
export const PATCH = PUT;
