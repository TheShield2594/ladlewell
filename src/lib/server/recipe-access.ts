import { error } from '@sveltejs/kit';
import { canEdit, getRecipe } from './recipes';
import { translate } from '$lib/i18n/core';
import type { Recipe } from '$lib/types';

/**
 * The recipe a signed-in request names (by slug or id), as that person sees it: 404 when there's none,
 * and with `edit`, 403 when they may not change it. Every page, action and API handler goes through here,
 * so who may change a recipe is decided in one place.
 */
export function recipeFor(locals: App.Locals, slugOrId: string, opts: { edit?: boolean } = {}): Recipe {
	const r = getRecipe(slugOrId, locals.user?.id);
	if (!r) throw error(404, translate(locals.locale, 'Recipe not found'));
	if (opts.edit && !canEdit(r, locals.user!)) throw error(403, translate(locals.locale, 'This recipe is locked by its owner.'));
	return r;
}
