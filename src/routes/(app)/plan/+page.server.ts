import { fail } from '@sveltejs/kit';
import { all, get, run, uid } from '$lib/server/db';
import { addRecipeToList, ensureList, lists } from '$lib/server/shopping';
import { isoDate } from '$lib/format';
import { MEALS } from '$lib/types';

function weekStart(param: string | null) {
	const d = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? new Date(param + 'T12:00:00') : new Date();
	const day = (d.getDay() + 6) % 7; // Monday first
	d.setDate(d.getDate() - day);
	return d;
}

export const load = ({ url }) => {
	const start = weekStart(url.searchParams.get('week'));
	const end = new Date(start);
	end.setDate(end.getDate() + 6);
	const entries = all<Record<string, any>>(
		`SELECT m.id, m.date, m.meal, m.title, m.note, m.scale, r.id AS recipe_id, r.slug, r.name, r.image
		 FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id WHERE m.date BETWEEN ? AND ? ORDER BY m.date, m.rowid`,
		isoDate(start), isoDate(end)
	);
	return { start: isoDate(start), today: isoDate(new Date()), entries, lists: lists() };
};

const validDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const actions = {
	add: async ({ request, locals }) => {
		const f = await request.formData();
		const date = f.get('date');
		const meal = String(f.get('meal') ?? 'dinner');
		const recipe = String(f.get('recipe') ?? '');
		const title = String(f.get('title') ?? '').trim();
		if (!validDate(date) || !(MEALS as readonly string[]).includes(meal)) return fail(400);
		const r = recipe ? get<{ id: string }>('SELECT id FROM recipes WHERE id = ? OR slug = ?', recipe, recipe) : null;
		if (!r && !title) return fail(400, { error: 'Pick a recipe or write a note.' });
		run('INSERT INTO meal_plan (id, date, meal, recipe_id, title, created_by) VALUES (?,?,?,?,?,?)', uid(), date, meal, r?.id ?? null, r ? '' : title, locals.user!.id);
	},
	random: async ({ request, locals }) => {
		const f = await request.formData();
		const date = f.get('date');
		const meal = String(f.get('meal') ?? 'dinner');
		if (!validDate(date)) return fail(400);
		const cat = meal === 'dinner' ? '' : meal;
		// Prefer recipes not cooked or planned in the last 3 weeks; match the meal as a category when possible
		const pick =
			(cat && get<{ id: string }>(
				`SELECT r.id FROM recipes r JOIN recipe_terms rt ON rt.recipe_id = r.id JOIN terms t ON t.id = rt.term_id
				 WHERE t.kind = 'category' AND t.slug = ? AND r.id NOT IN (SELECT recipe_id FROM meal_plan WHERE recipe_id IS NOT NULL AND date > date(?, '-21 days'))
				 ORDER BY random() LIMIT 1`, cat, date)) ||
			get<{ id: string }>(
				`SELECT id FROM recipes WHERE id NOT IN (SELECT recipe_id FROM meal_plan WHERE recipe_id IS NOT NULL AND date > date(?, '-21 days'))
				 AND id NOT IN (SELECT recipe_id FROM journal WHERE kind = 'made' AND at > datetime('now', '-14 days')) ORDER BY random() LIMIT 1`, date) ||
			get<{ id: string }>('SELECT id FROM recipes ORDER BY random() LIMIT 1');
		if (!pick) return fail(400, { error: 'Add some recipes first.' });
		run('INSERT INTO meal_plan (id, date, meal, recipe_id, created_by) VALUES (?,?,?,?,?)', uid(), date, meal, pick.id, locals.user!.id);
	},
	move: async ({ request }) => {
		const f = await request.formData();
		if (!validDate(f.get('date'))) return fail(400);
		run('UPDATE meal_plan SET date = ?, meal = coalesce(?, meal) WHERE id = ?', f.get('date'), f.get('meal') || null, f.get('id'));
	},
	remove: async ({ request }) => {
		run('DELETE FROM meal_plan WHERE id = ?', String((await request.formData()).get('id')));
	},
	shop: async ({ request }) => {
		const f = await request.formData();
		const start = String(f.get('start'));
		const listId = String(f.get('list') || '') || ensureList();
		const end = new Date(start + 'T12:00:00');
		end.setDate(end.getDate() + 6);
		const rows = all<{ recipe_id: string; scale: number }>('SELECT recipe_id, scale FROM meal_plan WHERE recipe_id IS NOT NULL AND date BETWEEN ? AND ?', start, isoDate(end));
		let n = 0;
		for (const r of rows) n += addRecipeToList(listId, r.recipe_id, r.scale, { skipPantry: f.get('skipPantry') === '1' });
		return { shopped: n, listId, recipes: rows.length };
	}
};
