import { error } from '@sveltejs/kit';
import { canEdit, getRecipe } from './recipes';
import { libraryVisible } from './households';
import { translate } from '$lib/i18n/core';
import type { Recipe } from '$lib/types';

/**
 * The recipe a signed-in request names (by slug or id), as that person sees it: 404 when there's none,
 * and 404 too for a recipe their household may not see. With `edit`, 403 when they may not change it. Every page, action and API handler goes through here,
 * so who may change a recipe is decided in one place.
 */
export function recipeFor(locals: App.Locals, slugOrId: string, opts: { edit?: boolean } = {}): Recipe {
	const r = getRecipe(slugOrId, locals.user?.id);
	// A recipe of a household that keeps a separate library (or seen from one) is as good as not there.
	if (!r || (locals.user && !libraryVisible(r.householdId, locals.user.householdId))) throw error(404, translate(locals.locale, 'Recipe not found'));
	if (opts.edit && !canEdit(r, locals.user!)) throw error(403, translate(locals.locale, 'This recipe is locked by its owner.'));
	return r;
}
