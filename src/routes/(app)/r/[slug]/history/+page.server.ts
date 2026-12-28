import { error, redirect } from '@sveltejs/kit';
import { restoreVersion } from '$lib/server/recipes';
import { recipeFor } from '$lib/server/recipe-access';
import { differences, KEEP_VERSIONS, recipeVersions } from '$lib/server/recipe-history';
import { emitRecipe } from '$lib/server/webhooks';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	const recipe = recipeFor(locals, params.slug, { edit: true });
	return {
		recipe: { slug: recipe.slug, name: recipe.name }, keep: KEEP_VERSIONS,
		versions: recipeVersions(recipe).map((v) => ({ ...v, differs: differences(recipe, v) }))
	};
};

export const actions = {
	restore: async ({ request, params, locals }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
		const saved = restoreVersion(r.id, Number((await request.formData()).get('version')), locals.user!.id);
		if (!saved) throw error(404, translate(locals.locale, 'That version isn’t kept any more.'));
		emitRecipe('recipe.updated', r.householdId, { slug: saved.slug, name: saved.name });
		throw redirect(303, `/r/${saved.slug}`);
	}
};
