import { error } from '@sveltejs/kit';
import { recipeByShareToken } from '$lib/server/recipes';
import { publicRecipe } from '$lib/server/explore';
import { translate } from '$lib/i18n/core';

/** A share link shows the same public view of a recipe as the explore pages, never the whole record. */
export const load = ({ params, locals }) => {
	const recipe = recipeByShareToken(params.token);
	if (!recipe) throw error(404, translate(locals.locale, 'This link has expired or was turned off.'));
	return { recipe: publicRecipe(recipe) };
};
