import { error, fail, redirect } from '@sveltejs/kit';
import { all, run, uid, get } from '$lib/server/db';
import { canEdit, deleteRecipe, duplicateRecipe, getRecipe, setUserRecipe } from '$lib/server/recipes';
import { removeAsset, removeImage, storeAsset, storeImage } from '$lib/server/images';
import { getSetting } from '$lib/server/settings';
import { emit } from '$lib/server/webhooks';
import { addRecipeToList, ensureList, lists } from '$lib/server/shopping';
import { pantryUsage, usePantry } from '$lib/server/pantry';
import { isoDate } from '$lib/format';
import { MEALS } from '$lib/types';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	const recipe = getRecipe(params.slug, locals.user!.id);
	if (!recipe) throw error(404, translate(locals.locale, 'Recipe not found'));
	const journal = all<Record<string, any>>(
		`SELECT j.id, j.kind, j.subject, j.body, j.at, j.image, u.name AS who FROM journal j LEFT JOIN users u ON u.id = j.user_id
		 WHERE j.recipe_id = ? ORDER BY j.at DESC LIMIT 50`, recipe.id
	);
	const share = get<{ value: string }>("SELECT value FROM settings WHERE key = ?", `share:${recipe.id}`);
	const assets = all<{ id: string; name: string; mime: string; size: number }>(
		'SELECT id, name, mime, size FROM recipe_assets WHERE recipe_id = ? ORDER BY created_at', recipe.id
	);
	const usedIn = all<{ slug: string; name: string }>(
		'SELECT DISTINCT r.slug, r.name FROM recipe_ingredients i JOIN recipes r ON r.id = i.recipe_id WHERE i.ref_recipe_id = ? ORDER BY r.name', recipe.id
	);
	const actions = getSetting<{ label: string; url: string }[]>('recipe_actions', []).map((a) => ({
		label: a.label,
		url: a.url.replace(/\{(name|slug|url|id)\}/g, (_, k) =>
			encodeURIComponent(k === 'name' ? recipe.name : k === 'slug' ? recipe.slug : k === 'id' ? recipe.id : (recipe.sourceUrl ?? ''))
		)
	}));
	return {
		recipe, journal, assets, usedIn, actions, lists: lists(locals.user!.householdId), today: isoDate(new Date()), share: share?.value ?? null,
		canEdit: canEdit(recipe, locals.user!),
		pantry: pantryUsage(recipe.id, locals.user!.householdId)
	};
};

function guard(slug: string, user: App.Locals['user'], locale: App.Locals['locale']) {
	const r = getRecipe(slug);
	if (!r) throw error(404);
	if (!canEdit(r, user!)) throw error(403, translate(locale, 'This recipe is locked by its owner.'));
	return r;
}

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
		const rid = await recipeId(params.slug);
		const photo = f.get('photo');
		const image = photo instanceof File && photo.size ? storeImage(rid, new Uint8Array(await photo.arrayBuffer())) : null;
		run("INSERT INTO journal (id, recipe_id, user_id, kind, subject, body, image) VALUES (?,?,?,?,?,?,?)", uid(), rid, locals.user!.id, 'made', 'Made this', body, image);
		// Ticked pantry rows: take what was used off the pantry.
		const uses = f.getAll('pantry').map((n) => ({ id: String(f.get(`pid-${n}`) ?? ''), quantity: Number(String(f.get(`qty-${n}`) ?? '').replace(',', '.')) }));
		const used = uses.length ? usePantry(locals.user!.householdId, uses) : 0;
		emit('recipe.made', { recipe: params.slug, by: locals.user!.name });
		return { made: true, used };
	},
	duplicate: async ({ params, locals }) => {
		const copy = duplicateRecipe(await recipeId(params.slug), locals.user!.id);
		if (!copy) throw error(404);
		throw redirect(303, `/r/${copy.slug}/edit`);
	},
	settings: async ({ params, locals, request }) => {
		const r = guard(params.slug, locals.user, locals.locale);
		const f = await request.formData();
		const settings = { locked: f.get('locked') === 'on', disableAmounts: f.get('disableAmounts') === 'on', hideNutrition: f.get('hideNutrition') === 'on' };
		run('UPDATE recipes SET settings = ? WHERE id = ?', JSON.stringify(settings), r.id);
		return { settingsSaved: true };
	},
	asset: async ({ params, locals, request }) => {
		const r = guard(params.slug, locals.user, locals.locale);
		const f = await request.formData();
		const file = f.get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { assetError: translate(locals.locale, 'Choose a file.') });
		const stored = storeAsset(new Uint8Array(await file.arrayBuffer()));
		if (!stored) return fail(400, { assetError: translate(locals.locale, 'Files can be up to 50 MB.') });
		const name = String(f.get('name') || '').trim() || file.name || 'Attachment';
		run('INSERT INTO recipe_assets (id, recipe_id, name, file, mime, size) VALUES (?,?,?,?,?,?)', uid(), r.id, name.slice(0, 200), stored, file.type || 'application/octet-stream', file.size);
		return { assetAdded: true };
	},
	removeAsset: async ({ params, locals, request }) => {
		const r = guard(params.slug, locals.user, locals.locale);
		const id = String((await request.formData()).get('id'));
		const a = get<{ file: string }>('SELECT file FROM recipe_assets WHERE id = ? AND recipe_id = ?', id, r.id);
		if (!a) return fail(404);
		run('DELETE FROM recipe_assets WHERE id = ?', id);
		removeAsset(a.file);
	},
	comment: async ({ params, locals, request }) => {
		const body = String((await request.formData()).get('body') ?? '').trim();
		if (!body) return fail(400);
		run("INSERT INTO journal (id, recipe_id, user_id, kind, subject, body) VALUES (?,?,?,?,?,?)", uid(), await recipeId(params.slug), locals.user!.id, 'comment', locals.user!.name, body);
	},
	unjournal: async ({ request }) => {
		const id = String((await request.formData()).get('id'));
		const j = get<{ image: string | null }>('SELECT image FROM journal WHERE id = ?', id);
		run('DELETE FROM journal WHERE id = ?', id);
		removeImage(j?.image);
	},
	list: async ({ params, request, locals }) => {
		const f = await request.formData();
		const listId = ensureList(locals.user!.householdId, String(f.get('list') || ''));
		const n = addRecipeToList(listId, await recipeId(params.slug), Number(f.get('scale') ?? 1) || 1, { skipPantry: f.get('skipPantry') === '1' });
		return { listed: n, listId };
	},
	plan: async ({ params, request, locals }) => {
		const f = await request.formData();
		const date = String(f.get('date') ?? '');
		const meal = String(f.get('meal') ?? 'dinner');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(MEALS as readonly string[]).includes(meal)) return fail(400);
		run('INSERT INTO meal_plan (id, date, meal, recipe_id, scale, created_by, household_id) VALUES (?,?,?,?,?,?,?)', uid(), date, meal, await recipeId(params.slug), Number(f.get('scale') ?? 1) || 1, locals.user!.id, locals.user!.householdId);
		emit('mealplan.created', { date, meal, recipe: params.slug }, locals.user!.householdId);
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
	delete: async ({ params, locals }) => {
		const r = guard(params.slug, locals.user, locals.locale);
		const files = all<{ file: string }>('SELECT file FROM recipe_assets WHERE recipe_id = ?', r.id);
		removeImage(deleteRecipe(r.id));
		for (const a of files) removeAsset(a.file);
		emit('recipe.deleted', { slug: r.slug, name: r.name });
		throw redirect(303, '/');
	}
};
