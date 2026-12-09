import { error, fail, redirect } from '@sveltejs/kit';
import { all, run, uid, get } from '$lib/server/db';
import { deleteRecipe, getRecipe, setUserRecipe } from '$lib/server/recipes';
import { removeImage } from '$lib/server/images';
import { addRecipeToList, ensureList, lists } from '$lib/server/shopping';
import { isoDate } from '$lib/format';
import { MEALS } from '$lib/types';

export const load = ({ params, locals }) => {
	const recipe = getRecipe(params.slug, locals.user!.id);
	if (!recipe) throw error(404, 'Recipe not found');
	const journal = all<Record<string, any>>(
		`SELECT j.id, j.kind, j.subject, j.body, j.at, u.name AS who FROM journal j LEFT JOIN users u ON u.id = j.user_id
		 WHERE j.recipe_id = ? ORDER BY j.at DESC LIMIT 50`, recipe.id
	);
	const share = get<{ value: string }>("SELECT value FROM settings WHERE key = ?", `share:${recipe.id}`);
	return { recipe, journal, lists: lists(), today: isoDate(new Date()), share: share?.value ?? null };
};

async function recipeId(slug: string) {
	const r = get<{ id: string }>('SELECT id FROM recipes WHERE slug = ? OR id = ?', slug, slug);
	if (!r) throw error(404);
	return r.id;
}

export const actions = {
	favorite: async ({ params, locals, request }) => {
		const f = await request.formData();
		setUserRecipe(locals.user!.id, await recipeId(params.slug), { favorite: f.get('on') === '1' });
	},
	rate: async ({ params, locals, request }) => {
		const f = await request.formData();
		const v = Number(f.get('rating'));
		setUserRecipe(locals.user!.id, await recipeId(params.slug), { rating: v >= 0.5 && v <= 5 ? v : null });
	},
	made: async ({ params, locals, request }) => {
		const f = await request.formData();
		const body = String(f.get('body') ?? '').trim();
		run("INSERT INTO journal (id, recipe_id, user_id, kind, subject, body) VALUES (?,?,?,?,?,?)", uid(), await recipeId(params.slug), locals.user!.id, 'made', 'Made this', body);
		return { made: true };
	},
	comment: async ({ params, locals, request }) => {
		const body = String((await request.formData()).get('body') ?? '').trim();
		if (!body) return fail(400);
		run("INSERT INTO journal (id, recipe_id, user_id, kind, subject, body) VALUES (?,?,?,?,?,?)", uid(), await recipeId(params.slug), locals.user!.id, 'comment', locals.user!.name, body);
	},
	unjournal: async ({ request }) => {
		run('DELETE FROM journal WHERE id = ?', String((await request.formData()).get('id')));
	},
	list: async ({ params, request }) => {
		const f = await request.formData();
		const listId = String(f.get('list') || '') || ensureList();
		const n = addRecipeToList(listId, await recipeId(params.slug), Number(f.get('scale') ?? 1) || 1, { skipPantry: f.get('skipPantry') === '1' });
		return { listed: n, listId };
	},
	plan: async ({ params, request, locals }) => {
		const f = await request.formData();
		const date = String(f.get('date') ?? '');
		const meal = String(f.get('meal') ?? 'dinner');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(MEALS as readonly string[]).includes(meal)) return fail(400);
		run('INSERT INTO meal_plan (id, date, meal, recipe_id, scale, created_by) VALUES (?,?,?,?,?,?)', uid(), date, meal, await recipeId(params.slug), Number(f.get('scale') ?? 1) || 1, locals.user!.id);
		return { planned: date };
	},
	share: async ({ params }) => {
		const id = await recipeId(params.slug);
		const token = crypto.randomUUID().replace(/-/g, '');
		run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', `share:${id}`, token);
		run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', `sharetoken:${token}`, id);
	},
	unshare: async ({ params }) => {
		const id = await recipeId(params.slug);
		const t = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', `share:${id}`);
		if (t) run('DELETE FROM settings WHERE key IN (?, ?)', `share:${id}`, `sharetoken:${t.value}`);
	},
	delete: async ({ params }) => {
		removeImage(deleteRecipe(await recipeId(params.slug)));
		throw redirect(303, '/');
	}
};
