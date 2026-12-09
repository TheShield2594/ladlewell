import { error } from '@sveltejs/kit';
import { getRecipe } from '$lib/server/recipes';
import { run, uid } from '$lib/server/db';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals, url }) => {
	const recipe = getRecipe(params.slug, locals.user!.id);
	if (!recipe) throw error(404, translate(locals.locale, 'Recipe not found'));
	return { recipe, startStep: Math.max(0, Number(url.searchParams.get('step') ?? 0) || 0) };
};

export const actions = {
	made: async ({ params, locals }) => {
		const r = getRecipe(params.slug);
		if (!r) throw error(404);
		run("INSERT INTO journal (id, recipe_id, user_id, kind, subject) VALUES (?,?,?,'made','Made this')", uid(), r.id, locals.user!.id);
		return { made: true };
	}
};
