import { error, json } from '@sveltejs/kit';
import { isIsoDate, isRealDay, isoDate } from '$lib/format';
import { MEALS } from '$lib/types';
import { findRecipeId } from '$lib/server/recipes';
import { REPEATS, isRepeat } from '$lib/repeat';
import { addMeal, addRepeatingMeal, isMeal, planEntries } from '$lib/server/mealplan';

/** GET ?start=YYYY-MM-DD&end=YYYY-MM-DD (default: the next 7 days) */
export const GET = ({ url, locals }) => {
	const start = url.searchParams.get('start') ?? isoDate(new Date());
	const end = url.searchParams.get('end') ?? isoDate(new Date(Date.now() + 6 * 86400_000));
	if (!isIsoDate(start) || !isIsoDate(end)) throw error(400, 'Dates are YYYY-MM-DD');
	return json(
		planEntries(locals.user!.householdId, start, end).map((m) => ({
			id: m.id, date: m.date, meal: m.meal, title: m.title, note: m.note, scale: m.scale, series: m.series_id, recipe: m.slug, recipeName: m.name
		}))
	);
};

/** POST {"date": "2026-12-24", "meal": "dinner", "recipe": "slug"} or {"date", "meal", "title": "Leftovers"}; repeat it with "repeat": "weekly", "until": "2027-03-31" */
export const POST = async ({ request, locals }) => {
	const b = await request.json().catch(() => ({}));
	if (!isRealDay(b.date)) throw error(400, 'date is YYYY-MM-DD');
	const meal = b.meal ?? 'dinner';
	if (!isMeal(meal)) throw error(400, `meal is one of ${MEALS.join(', ')}`);
	const recipeId = b.recipe ? findRecipeId(String(b.recipe), locals.user!.householdId) : null;
	if (b.recipe && !recipeId) throw error(404, 'Recipe not found');
	if (!recipeId && !b.title) throw error(400, 'Give a recipe or a title');
	const entry = { date: b.date, meal, recipeId, title: String(b.title ?? ''), note: String(b.note ?? ''), scale: Number(b.scale) || 1 };
	if (b.repeat != null) {
		if (!isRepeat(b.repeat)) throw error(400, `repeat is one of ${REPEATS.join(', ')}`);
		if (!isRealDay(b.until) || b.until < b.date) throw error(400, 'until is YYYY-MM-DD: the last day to repeat on, not before date');
		return json(addRepeatingMeal(locals.user!.householdId, locals.user!.id, entry, b.repeat, b.until), { status: 201 });
	}
	const id = addMeal(locals.user!.householdId, locals.user!.id, entry);
	return json({ id }, { status: 201 });
};
