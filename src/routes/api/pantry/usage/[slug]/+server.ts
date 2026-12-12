import { error, json } from '@sveltejs/kit';
import { findRecipeId } from '$lib/server/recipes';
import { pantryUsage } from '$lib/server/pantry';

/** GET /api/pantry/usage/{slug}?scale=2: which of a recipe's ingredients the pantry covers, and how much to take off. */
export const GET = ({ params, url, locals }) => {
	if (!findRecipeId(params.slug, locals.user!.householdId)) throw error(404);
	const scale = Number(url.searchParams.get('scale') ?? 1);
	return json(pantryUsage(params.slug, locals.user!.householdId, Number.isFinite(scale) && scale > 0 ? scale : 1));
};
