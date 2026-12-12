import { error } from '@sveltejs/kit';
import { exploreRecipe } from '$lib/server/explore';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	const recipe = exploreRecipe(params.slug);
	if (!recipe) throw error(404, translate(locals.locale, 'Recipe not found'));
	return { recipe };
};
