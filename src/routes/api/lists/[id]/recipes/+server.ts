import { error, json } from '@sveltejs/kit';
import { findRecipeId } from '$lib/server/recipes';
import { addRecipeToList, ownList } from '$lib/server/shopping';
import { flagField, nameField, numberField, readBody } from '$lib/server/api-body';

/** POST {"recipe": "pasta-al-pesto", "scale": 2, "skipPantry": true, "readyMade": ["pesto"]}: put a recipe's ingredients on a list */
export const POST = async ({ params, request, locals }) => {
	const hid = locals.user!.householdId;
	if (!ownList(params.id, hid)) throw error(404);
	const b = await readBody(request);
	const recipe = nameField(b, 'recipe');
	const id = recipe && findRecipeId(recipe, hid);
	if (!id) throw error(recipe ? 404 : 400, recipe ? 'Recipe not found' : 'recipe is required');
	const scale = numberField(b, 'scale', (n) => n > 0, 'more than 0') ?? 1;
	const made = b.readyMade ?? [];
	if (!Array.isArray(made) || made.length > 500) throw error(400, 'readyMade is a list of at most 500 recipe slugs');
	const readyMade = [...new Set(made.map(String))].flatMap((s) => findRecipeId(s, hid) ?? []);
	return json({ items: addRecipeToList(params.id, id, scale, { skipPantry: flagField(b, 'skipPantry'), readyMade }) });
};
