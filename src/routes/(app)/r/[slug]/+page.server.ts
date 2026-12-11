import { error, fail, redirect } from '@sveltejs/kit';
import { all, run, uid, get } from '$lib/server/db';
import { applySwitches, canEdit, duplicateRecipe, recipeSwitches, removeRecipe, setShared, setUserRecipe, shareToken } from '$lib/server/recipes';
import { recipeFor } from '$lib/server/recipe-access';
import { addEntry, canChangeEntry, deleteEntry, markMade, updateEntry } from '$lib/server/journal';
import { removeAsset, storeAsset, storeImage } from '$lib/server/images';
import { actionKey, fillUrl, recipeActions, runPostAction } from '$lib/server/recipe-actions';
import { emit } from '$lib/server/webhooks';
import { addRecipeToList, ensureList, lists } from '$lib/server/shopping';
import { pantryUsage, usePantry } from '$lib/server/pantry';
import { isoDate } from '$lib/format';
import { MEALS, RECIPE_SWITCHES } from '$lib/types';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	const recipe = recipeFor(locals, params.slug);
	type J = { id: string; kind: string; subject: string; body: string; at: string; image: string | null; user_id: string | null; who: string | null; avatar: string | null };
	const journal = all<J>(
		`SELECT j.id, j.kind, j.subject, j.body, j.at, j.image, j.user_id, u.name AS who, u.avatar FROM journal j LEFT JOIN users u ON u.id = j.user_id
		 WHERE j.recipe_id = ? ${recipe.settings.disableComments ? "AND j.kind = 'made'" : ''} ORDER BY j.at DESC LIMIT 50`, recipe.id
	).map(({ user_id, ...j }) => ({ ...j, canChange: canChangeEntry({ user_id }, locals.user!) }));
	const assets = all<{ id: string; name: string; mime: string; size: number }>(
		'SELECT id, name, mime, size FROM recipe_assets WHERE recipe_id = ? ORDER BY created_at', recipe.id
	);
	const usedIn = all<{ slug: string; name: string }>(
		'SELECT DISTINCT r.slug, r.name FROM recipe_ingredients i JOIN recipes r ON r.id = i.recipe_id WHERE i.ref_recipe_id = ? ORDER BY r.name', recipe.id
	);
	// A POST action's address stays on the server: the page only gets its label.
	const actions = recipeActions().map((a) => ({ key: actionKey(a), label: a.label, type: a.type, url: a.type === 'link' ? fillUrl(a.url, recipe) : null }));
	return {
		recipe, journal, assets, usedIn, actions, lists: lists(locals.user!.householdId), today: isoDate(new Date()), share: shareToken(recipe.id),
		switches: recipeSwitches(recipe),
		canEdit: canEdit(recipe, locals.user!),
		pantry: pantryUsage(recipe.id, locals.user!.householdId)
	};
};

export const actions = {
	favorite: async ({ params, locals, request }) => {
		const f = await request.formData();
		setUserRecipe(locals.user!.id, recipeFor(locals, params.slug).id, { favorite: f.get('on') === '1' });
	},
	rate: async ({ params, locals, request }) => {
		const f = await request.formData();
		const v = Number(f.get('rating'));
		setUserRecipe(locals.user!.id, recipeFor(locals, params.slug).id, { rating: v >= 0.5 && v <= 5 ? v : null });
	},
	made: async ({ params, locals, request }) => {
		const f = await request.formData();
		const body = String(f.get('body') ?? '').trim();
		const r = recipeFor(locals, params.slug);
		const photo = f.get('photo');
		const image = photo instanceof File && photo.size ? storeImage(r.id, new Uint8Array(await photo.arrayBuffer())) : null;
		markMade(r, locals.user!, { body, image, day: String(f.get('day') ?? '') });
		// Ticked pantry rows: take what was used off the pantry.
		const uses = f.getAll('pantry').map((n) => ({ id: String(f.get(`pid-${n}`) ?? ''), quantity: Number(String(f.get(`qty-${n}`) ?? '').replace(',', '.')) }));
		const used = uses.length ? usePantry(locals.user!.householdId, uses) : 0;
		return { made: true, used };
	},
	duplicate: async ({ params, locals }) => {
		const copy = duplicateRecipe(recipeFor(locals, params.slug).id, locals.user!.id);
		if (!copy) throw error(404);
		throw redirect(303, `/r/${copy.slug}/edit`);
	},
	settings: async ({ params, locals, request }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
		const f = await request.formData();
		applySwitches(r.id, Object.fromEntries(RECIPE_SWITCHES.map((k) => [k, f.get(k) === 'on'])));
		return { settingsSaved: true };
	},
	asset: async ({ params, locals, request }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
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
		const r = recipeFor(locals, params.slug, { edit: true });
		const id = String((await request.formData()).get('id'));
		const a = get<{ file: string }>('SELECT file FROM recipe_assets WHERE id = ? AND recipe_id = ?', id, r.id);
		if (!a) return fail(404);
		run('DELETE FROM recipe_assets WHERE id = ?', id);
		removeAsset(a.file);
	},
	comment: async ({ params, locals, request }) => {
		const body = String((await request.formData()).get('body') ?? '').trim();
		if (!body) return fail(400);
		const r = recipeFor(locals, params.slug);
		if (r.settings.disableComments) return fail(403);
		addEntry(r.id, locals.user!.id, 'comment', locals.user!.name, body);
	},
	editJournal: async ({ request, locals }) => {
		const f = await request.formData();
		if (!updateEntry(String(f.get('id')), locals.user!, { body: String(f.get('body') ?? ''), day: String(f.get('day') ?? '') })) return fail(403);
		return { journalSaved: true };
	},
	unjournal: async ({ request, locals }) => {
		if (!deleteEntry(String((await request.formData()).get('id')), locals.user!)) return fail(403);
	},
	list: async ({ params, request, locals }) => {
		const f = await request.formData();
		const listId = ensureList(locals.user!.householdId, String(f.get('list') || ''));
		const n = addRecipeToList(listId, recipeFor(locals, params.slug).id, Number(f.get('scale') ?? 1) || 1, { skipPantry: f.get('skipPantry') === '1' });
		return { listed: n, listId };
	},
	plan: async ({ params, request, locals }) => {
		const f = await request.formData();
		const date = String(f.get('date') ?? '');
		const meal = String(f.get('meal') ?? 'dinner');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(MEALS as readonly string[]).includes(meal)) return fail(400);
		run('INSERT INTO meal_plan (id, date, meal, recipe_id, scale, created_by, household_id) VALUES (?,?,?,?,?,?,?)', uid(), date, meal, recipeFor(locals, params.slug).id, Number(f.get('scale') ?? 1) || 1, locals.user!.id, locals.user!.householdId);
		emit('mealplan.created', { date, meal, recipe: params.slug }, locals.user!.householdId);
		return { planned: date };
	},
	runAction: async ({ params, request, locals, url }) => {
		const f = await request.formData();
		const key = String(f.get('key') ?? '');
		const action = recipeActions().find((a) => actionKey(a) === key);
		const r = recipeFor(locals, params.slug);
		if (!action || action.type !== 'post') return fail(400, { actionError: translate(locals.locale, 'That action no longer exists.') });
		const scale = Number(f.get('scale')) > 0 ? Number(f.get('scale')) : 1;
		try {
			const res = await runPostAction(action, r, scale, url.origin);
			if (!res.ok) return fail(502, { actionError: translate(locals.locale, '“{label}” failed: the server answered {status}.', { label: action.label, status: res.status }) });
		} catch (e) {
			return fail(502, { actionError: translate(locals.locale, '“{label}” failed: {reason}', { label: action.label, reason: (e as Error).message }) });
		}
		return { actionDone: action.label };
	},
	// The share link is the Public switch, so it's guarded like the other recipe settings.
	share: async ({ params, locals }) => {
		setShared(recipeFor(locals, params.slug, { edit: true }).id, true);
	},
	unshare: async ({ params, locals }) => {
		setShared(recipeFor(locals, params.slug, { edit: true }).id, false);
	},
	delete: async ({ params, locals }) => {
		removeRecipe(recipeFor(locals, params.slug, { edit: true }).id);
		throw redirect(303, '/');
	}
};
