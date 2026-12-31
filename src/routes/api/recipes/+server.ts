import { error, json } from '@sveltejs/kit';
import { attachImage, getRecipe, listRecipes, pageFromParams, queryFromParams, saveRecipe } from '$lib/server/recipes';
import { addRecipeFromLink } from '$lib/server/recipe-link';
import { fetchImage } from '$lib/server/images';
import { emitRecipe } from '$lib/server/webhooks';
import type { RecipeDraft } from '$lib/types';
import { readRecipeBody } from '$lib/server/api-recipe';
import { resolveFavorites } from '$lib/server/people';

const withoutPerson = <T extends { person: unknown }>({ person: _p, ...q }: T) => q;

export const GET = ({ url, locals }) => {
	const p = url.searchParams;
	return json(
		listRecipes(locals.user!.id, {
			...withoutPerson(resolveFavorites(queryFromParams(p), locals.user!)),
			fuzzy: true,
			...pageFromParams(p)
		})
	);
};

/** Create a recipe: send a RecipeDraft, or {"url": "…"} to import one from a website. */
export const POST = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') throw error(400, 'Send JSON');
	if (typeof body.url === 'string') {
		const { id } = await addRecipeFromLink(body.url, locals.user!.id, { imageUrl: body.imageUrl, locale: locals.locale }).catch((e) => { throw error(422, (e as Error).message); });
		return json(getRecipe(id, locals.user!.id), { status: 201 });
	}
	if (!body.name) throw error(400, 'A recipe needs a name');
	const draft: RecipeDraft = { name: body.name, ingredients: [], steps: [], ...readRecipeBody(body) };
	const { id, slug } = saveRecipe(draft, { userId: locals.user!.id, importSource: 'api' });
	const bytes = body.imageUrl ? await fetchImage(body.imageUrl) : null;
	if (bytes) attachImage(id, bytes);
	emitRecipe('recipe.created', locals.user!.householdId, { slug, name: draft.name });
	return json(getRecipe(id, locals.user!.id), { status: 201 });
};
