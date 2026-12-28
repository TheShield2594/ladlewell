import { json } from '@sveltejs/kit';
import { getRecipe, setUserRecipe } from '$lib/server/recipes';
import { recipeFor } from '$lib/server/recipe-access';
import { flagField, numberField, readBody } from '$lib/server/api-body';

/** PUT {"rating": 4.5, "favorite": true}: your own rating (null takes it away) and whether it's one of your favorites. Send either or both. */
export const PUT = async ({ params, request, locals }) => {
	const r = recipeFor(locals, params.slug);
	const b = await readBody(request);
	const rating = numberField(b, 'rating', (n) => n >= 0.5 && n <= 5 && Number.isInteger(n * 2), 'half a star to 5, in halves, or null');
	setUserRecipe(locals.user!.id, r.id, { rating, favorite: flagField(b, 'favorite') });
	const now = getRecipe(r.id, locals.user!.id)!;
	return json({ rating: now.rating, favorite: now.favorite });
};
export const PATCH = PUT;
