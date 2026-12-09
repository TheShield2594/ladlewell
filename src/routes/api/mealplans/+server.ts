import { error, json } from '@sveltejs/kit';
import { all, get, run, uid } from '$lib/server/db';
import { isoDate } from '$lib/format';
import { MEALS } from '$lib/types';
import { emit } from '$lib/server/webhooks';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** GET ?start=YYYY-MM-DD&end=YYYY-MM-DD (default: the next 7 days) */
export const GET = ({ url, locals }) => {
	const start = url.searchParams.get('start') ?? isoDate(new Date());
	const end = url.searchParams.get('end') ?? isoDate(new Date(Date.now() + 6 * 86400_000));
	if (!DATE.test(start) || !DATE.test(end)) throw error(400, 'Dates are YYYY-MM-DD');
	return json(
		all(
			`SELECT m.id, m.date, m.meal, m.title, m.note, m.scale, r.slug AS recipe, r.name AS recipeName FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id
			 WHERE m.household_id = ? AND m.date BETWEEN ? AND ? ORDER BY m.date`, locals.user!.householdId, start, end
		)
	);
};

/** POST {"date": "2026-12-24", "meal": "dinner", "recipe": "slug"} or {"date", "meal", "title": "Leftovers"} */
export const POST = async ({ request, locals }) => {
	const b = await request.json().catch(() => ({}));
	if (!DATE.test(b.date ?? '')) throw error(400, 'date is YYYY-MM-DD');
	const meal = b.meal ?? 'dinner';
	if (!(MEALS as readonly string[]).includes(meal)) throw error(400, `meal is one of ${MEALS.join(', ')}`);
	const r = b.recipe ? get<{ id: string }>('SELECT id FROM recipes WHERE slug = ? OR id = ?', b.recipe, b.recipe) : null;
	if (b.recipe && !r) throw error(404, 'Recipe not found');
	if (!r && !b.title) throw error(400, 'Give a recipe or a title');
	const id = uid();
	run('INSERT INTO meal_plan (id, date, meal, recipe_id, title, note, scale, created_by, household_id) VALUES (?,?,?,?,?,?,?,?,?)',
		id, b.date, meal, r?.id ?? null, r ? '' : String(b.title), String(b.note ?? ''), Number(b.scale) || 1, locals.user!.id, locals.user!.householdId);
	emit('mealplan.created', { date: b.date, meal }, locals.user!.householdId);
	return json({ id }, { status: 201 });
};
