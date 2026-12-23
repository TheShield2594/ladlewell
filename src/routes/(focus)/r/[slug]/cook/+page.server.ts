import { recipeFor } from '$lib/server/recipe-access';
import { aiEnabled } from '$lib/server/ai';
import { markMade } from '$lib/server/journal';

export const load = ({ params, locals, url }) => ({
	recipe: recipeFor(locals, params.slug),
	ai: aiEnabled(),
	startStep: Math.max(0, Number(url.searchParams.get('step') ?? 0) || 0)
});

export const actions = {
	made: async ({ params, locals }) => {
		markMade(recipeFor(locals, params.slug), locals.user!);
		return { made: true };
	}
};
