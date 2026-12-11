import { recipeFor } from '$lib/server/recipe-access';
import { handleRecipeForm } from '$lib/server/recipe-form';

export const load = ({ params, locals }) => ({ recipe: recipeFor(locals, params.slug, { edit: true }) });

export const actions = {
	default: async ({ request, params, locals }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
		return handleRecipeForm(request, { id: r.id, userId: locals.user!.id, locale: locals.locale });
	}
};
