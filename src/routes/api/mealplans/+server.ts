import { error, json } from '@sveltejs/kit';
import { isIsoDate, isoDate } from '$lib/format';
import { MEALS } from '$lib/types';
import { findRecipeId } from '$lib/server/recipes';
import { REPEATS } from '$lib/repeat';
import { planEntries, planMeal, readSlot } from '$lib/server/mealplan';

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

const WRONG = {
	date: 'date is YYYY-MM-DD',
	meal: `meal is one of ${MEALS.join(', ')}`,
	repeat: `repeat is one of ${REPEATS.join(', ')}`,
	until: 'until is YYYY-MM-DD: the last day to repeat on, not before date'
};

/** POST {"date": "2026-12-24", "meal": "dinner", "recipe": "slug"} or {"date", "meal", "title": "Leftovers"}; repeat it with "repeat": "weekly", "until": "2027-03-31" */
export const POST = async ({ request, locals }) => {
	const b = await request.json().catch(() => ({}));
	const slot = readSlot({ date: b.date, meal: b.meal, repeat: b.repeat, until: b.until });
	if ('wrong' in slot) throw error(400, WRONG[slot.wrong]);
	const recipeId = b.recipe ? findRecipeId(String(b.recipe), locals.user!.householdId) : null;
	if (b.recipe && !recipeId) throw error(404, 'Recipe not found');
	if (!recipeId && !b.title) throw error(400, 'Give a recipe or a title');
	const planned = planMeal(locals.user!.householdId, locals.user!.id, slot, { recipeId, title: String(b.title ?? ''), note: String(b.note ?? ''), scale: Number(b.scale) || 1 });
	return json(slot.repeat ? planned : { id: planned.id }, { status: 201 });
};
