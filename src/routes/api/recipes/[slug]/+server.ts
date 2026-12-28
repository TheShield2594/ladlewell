import { json } from '@sveltejs/kit';
import { getRecipe, purgeRecipe, saveRecipe, trashRecipe } from '$lib/server/recipes';
import { readRecipeBody } from '$lib/server/api-recipe';
import { recipeFor } from '$lib/server/recipe-access';
import { emitRecipe } from '$lib/server/webhooks';

export const GET = ({ params, locals }) => json(recipeFor(locals, params.slug));

/** Replace a recipe. Fields you leave out keep their current values; those you send are read as on POST. */
export const PUT = async ({ params, locals, request }) => {
	const r = recipeFor(locals, params.slug, { edit: true });
	const body = readRecipeBody(await request.json().catch(() => null));
	const { slug } = saveRecipe({ ...r, ...body }, { id: r.id, userId: locals.user!.id });
	emitRecipe('recipe.updated', r.householdId, { slug, name: body.name ?? r.name });
	return json(getRecipe(r.id, locals.user!.id));
};
export const PATCH = PUT;

/** Move a recipe to the trash; with ?permanent=true, delete it for good. */
export const DELETE = ({ params, locals, url }) => {
	const r = recipeFor(locals, params.slug, { edit: true });
	if (url.searchParams.get('permanent') === 'true') purgeRecipe(r.id);
	else trashRecipe(r.id, locals.user!.id);
	return new Response(null, { status: 204 });
};
