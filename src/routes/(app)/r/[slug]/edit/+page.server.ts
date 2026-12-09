import { error } from '@sveltejs/kit';
import { getRecipe } from '$lib/server/recipes';
import { handleRecipeForm } from '$lib/server/recipe-form';

export const load = ({ params, locals }) => {
	const recipe = getRecipe(params.slug, locals.user!.id);
	if (!recipe) throw error(404, 'Recipe not found');
	return { recipe };
};

export const actions = {
	default: async ({ request, params, locals }) => {
		const r = getRecipe(params.slug);
		if (!r) throw error(404);
		return handleRecipeForm(request, { id: r.id, userId: locals.user!.id });
	}
};
