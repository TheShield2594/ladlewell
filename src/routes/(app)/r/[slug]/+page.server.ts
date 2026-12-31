import { currency, recipeEstimate } from '$lib/server/costing';
import { error, fail, redirect } from '@sveltejs/kit';
import { applySwitches, canEdit, duplicateRecipe, recipeSwitches, recipesUsing, setShared, trashRecipe, setUserRecipe, shareToken } from '$lib/server/recipes';
import { recipeFor } from '$lib/server/recipe-access';
import { hasVersions } from '$lib/server/recipe-history';
import { addEntry, deleteEntry, markMade, recipeJournal, updateEntry } from '$lib/server/journal';
import { storeImage } from '$lib/server/images';
import { addRecipeAsset, recipeAssets, removeRecipeAsset } from '$lib/server/assets';
import { actionKey, fillUrl, recipeActions, runPostAction } from '$lib/server/recipe-actions';
import { recipePdfLeavesOut } from '$lib/server/pdf';
import { addRecipeToList, ensureList, lists } from '$lib/server/shopping';
import { subRecipesOf } from '$lib/server/sub-recipes';
import { pantryUsage, usePantry } from '$lib/server/pantry';
import { isoDate } from '$lib/format';
import { aiEnabled } from '$lib/server/ai';
import { planMeal, slotFromForm } from '$lib/server/mealplan';
import { RECIPE_SWITCHES } from '$lib/types';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	const recipe = recipeFor(locals, params.slug);
	const journal = recipeJournal(recipe.id, locals.user!, { madeOnly: !!recipe.settings.disableComments });
	const assets = recipeAssets(recipe.id);
	const usedIn = recipesUsing(recipe.id, locals.user!.householdId);
	// A POST action's address stays on the server: the page only gets its label.
	const actions = recipeActions().map((a) => ({ key: actionKey(a), label: a.label, type: a.type, url: a.type === 'link' ? fillUrl(a.url, recipe) : null }));
	return {
		edited: hasVersions(recipe.id),
		recipe, journal, assets, usedIn, actions, lists: lists(locals.user!.householdId), today: isoDate(new Date()), share: shareToken(recipe.id),
		switches: recipeSwitches(recipe),
		canEdit: canEdit(recipe, locals.user!),
		pantry: pantryUsage(recipe.id, locals.user!.householdId),
		estimate: recipeEstimate(recipe),
		subRecipes: subRecipesOf([{ id: recipe.id, scale: 1 }], locals.user!.householdId),
		pdfGaps: recipePdfLeavesOut(recipe),
		currency: currency(),
		ai: aiEnabled()
	};
};

/** The browser's getTimezoneOffset, when the form sent a sensible one. */
const offsetOf = (v: FormDataEntryValue | null) => (typeof v === 'string' && /^-?\d{1,3}$/.test(v) ? Number(v) : null);

/** Why an action's request failed; the address it went to is for admins to know. */
function whyNot(e: Error, locals: App.Locals): string {
	if (locals.user!.isAdmin) return e.message;
	console.warn(`Recipe action: ${e.message}`);
	return translate(locals.locale, 'couldn’t reach the server');
}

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
		markMade(r, locals.user!, { body, image, day: String(f.get('day') ?? ''), tz: offsetOf(f.get('tz')) });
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
		const name = String(f.get('name') || '').trim() || file.name || 'Attachment';
		if (!addRecipeAsset(r.id, new Uint8Array(await file.arrayBuffer()), name, file.type)) return fail(400, { assetError: translate(locals.locale, 'Files can be up to 50 MB.') });
		return { assetAdded: true };
	},
	removeAsset: async ({ params, locals, request }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
		if (!removeRecipeAsset(r.id, String((await request.formData()).get('id')))) return fail(404);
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
		if (!updateEntry(String(f.get('id')), locals.user!, { body: String(f.get('body') ?? ''), day: String(f.get('day') ?? ''), dayWas: String(f.get('dayWas') ?? '') })) return fail(403);
		return { journalSaved: true };
	},
	unjournal: async ({ request, locals }) => {
		if (!deleteEntry(String((await request.formData()).get('id')), locals.user!)) return fail(403);
	},
	list: async ({ params, request, locals }) => {
		const f = await request.formData();
		const listId = ensureList(locals.user!.householdId, String(f.get('list') || ''));
		const n = addRecipeToList(listId, recipeFor(locals, params.slug).id, Number(f.get('scale') ?? 1) || 1, { skipPantry: f.get('skipPantry') === '1', readyMade: f.getAll('readyMade').map(String) });
		return { listed: n, listId };
	},
	plan: async ({ params, request, locals }) => {
		const f = await request.formData();
		const slot = slotFromForm(f);
		if ('wrong' in slot) return slot.wrong === 'until' ? fail(400, { error: translate(locals.locale, 'Pick the last day to repeat on.') }) : fail(400);
		const { count } = planMeal(locals.user!.householdId, locals.user!.id, slot, { recipeId: recipeFor(locals, params.slug).id, scale: Number(f.get('scale') ?? 1) || 1 });
		return { planned: slot.date, times: count };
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
			return fail(502, { actionError: translate(locals.locale, '“{label}” failed: {reason}', { label: action.label, reason: whyNot(e as Error, locals) }) });
		}
		return { actionDone: action.label };
	},
	// The share link is the Public switch, so it's guarded like the other recipe settings.
	share: async ({ params, locals }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
		setShared(r.id, true);
		return { shared: shareToken(r.id) };
	},
	unshare: async ({ params, locals }) => {
		setShared(recipeFor(locals, params.slug, { edit: true }).id, false);
	},
	delete: async ({ params, locals }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
		trashRecipe(r.id, locals.user!.id);
		throw redirect(303, `/?trashed=${encodeURIComponent(r.id)}`);
	}
};
