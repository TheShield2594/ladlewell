import { error } from '@sveltejs/kit';
import { canEdit, getRecipe } from '$lib/server/recipes';
import { handleRecipeForm } from '$lib/server/recipe-form';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	const recipe = getRecipe(params.slug, locals.user!.id);
	if (!recipe) throw error(404, translate(locals.locale, 'Recipe not found'));
	if (!canEdit(recipe, locals.user!)) throw error(403, translate(locals.locale, 'This recipe is locked by its owner.'));
	return { recipe };
};

export const actions = {
	default: async ({ request, params, locals }) => {
		const r = getRecipe(params.slug);
		if (!r) throw error(404);
		if (!canEdit(r, locals.user!)) throw error(403, translate(locals.locale, 'This recipe is locked by its owner.'));
		return handleRecipeForm(request, { id: r.id, userId: locals.user!.id, locale: locals.locale });
	}
};
