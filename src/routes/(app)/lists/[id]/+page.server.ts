import { mayEditRecords, reachOf } from '$lib/server/households';
import { error, fail } from '@sveltejs/kit';
import { labelOrder, listChanged, listItems, listRecipeRefs, listVersion, ownList, removeRecipeFromList, renameList, setLabelOrder, uncheckAll } from '$lib/server/shopping';
import { putAway } from '$lib/server/pantry';
import { builtinAisles, labelColors } from '$lib/server/foods';
import { aisleNames } from '$lib/server/organize';
import { translate } from '$lib/i18n/core';

function guard(id: string, locals: App.Locals) {
	const list = ownList(id, locals.user!.householdId);
	const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the key
	if (!list) throw error(404, t('List not found'));
	return list;
}

export const load = ({ params, locals }) => ({
	/** Tells the page which of its own changes this copy already has. */
	loadedAt: Date.now(),
	list: guard(params.id, locals),
	version: listVersion(params.id),
	items: listItems(params.id),
	aisles: [...new Set([...builtinAisles(), ...aisleNames(reachOf(locals.user!))])],
	recipes: listRecipeRefs(params.id),
	order: labelOrder(params.id),
	colors: labelColors(),
	/** A food's aisle is the same for everyone, so remembering one is part of managing foods. */
	mayRemember: mayEditRecords(locals.user!)
});

export const actions = {
	rename: async ({ request, params, locals }) => {
		guard(params.id, locals);
		if (renameList(params.id, String((await request.formData()).get('name') ?? ''))) listChanged(params.id, 1);
	},
	putAway: async ({ params, locals }) => {
		guard(params.id, locals);
		return { putAway: putAway(locals.user!.householdId, params.id) };
	},
	removeRecipe: async ({ request, params, locals }) => {
		guard(params.id, locals);
		const removed = removeRecipeFromList(params.id, String((await request.formData()).get('recipe') ?? ''));
		listChanged(params.id, removed);
		return { removed };
	},
	order: async ({ request, params, locals }) => {
		guard(params.id, locals);
		try {
			const order = JSON.parse(String((await request.formData()).get('order') ?? '[]'));
			if (!Array.isArray(order)) return;
			if (setLabelOrder(params.id, order)) listChanged(params.id, 1);
		} catch {
			return fail(400);
		}
	},
	uncheckAll: async ({ params, locals }) => {
		guard(params.id, locals);
		listChanged(params.id, Number(uncheckAll(params.id)));
	}
};
