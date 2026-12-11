import { error, json } from '@sveltejs/kit';
import { getRecipe, removeRecipe, saveRecipe } from '$lib/server/recipes';
import { recipeFor } from '$lib/server/recipe-access';
import { emit } from '$lib/server/webhooks';

export const GET = ({ params, locals }) => json(recipeFor(locals, params.slug));

/** Replace a recipe. Fields you leave out keep their current values. */
export const PUT = async ({ params, locals, request }) => {
	const r = recipeFor(locals, params.slug, { edit: true });
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') throw error(400, 'Send JSON');
	const { slug } = saveRecipe({ ...r, ...body }, { id: r.id, userId: locals.user!.id });
	emit('recipe.updated', { slug, name: body.name ?? r.name });
	return json(getRecipe(r.id, locals.user!.id));
};
export const PATCH = PUT;

export const DELETE = ({ params, locals }) => {
	const r = recipeFor(locals, params.slug, { edit: true });
	removeRecipe(r.id);
	return new Response(null, { status: 204 });
};
