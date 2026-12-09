import { error, json } from '@sveltejs/kit';
import { canEdit, deleteRecipe, getRecipe, saveRecipe } from '$lib/server/recipes';
import { removeImage } from '$lib/server/images';
import { emit } from '$lib/server/webhooks';

function load(slug: string, user: App.Locals['user'], edit = false) {
	const r = getRecipe(slug, user!.id);
	if (!r) throw error(404, 'Recipe not found');
	if (edit && !canEdit(r, user!)) throw error(403, 'This recipe is locked');
	return r;
}

export const GET = ({ params, locals }) => json(load(params.slug, locals.user));

/** Replace a recipe. Fields you leave out keep their current values. */
export const PUT = async ({ params, locals, request }) => {
	const r = load(params.slug, locals.user, true);
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') throw error(400, 'Send JSON');
	const { slug } = saveRecipe({ ...r, ...body }, { id: r.id, userId: locals.user!.id });
	emit('recipe.updated', { slug, name: body.name ?? r.name });
	return json(getRecipe(r.id, locals.user!.id));
};
export const PATCH = PUT;

export const DELETE = ({ params, locals }) => {
	const r = load(params.slug, locals.user, true);
	removeImage(deleteRecipe(r.id));
	emit('recipe.deleted', { slug: r.slug, name: r.name });
	return new Response(null, { status: 204 });
};
