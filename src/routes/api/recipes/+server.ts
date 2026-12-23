import { error, json } from '@sveltejs/kit';
import { attachImage, getRecipe, listRecipes, queryFromParams, saveRecipe } from '$lib/server/recipes';
import { importFromUrl } from '$lib/server/importers/video';
import { fetchImage } from '$lib/server/images';
import { emit } from '$lib/server/webhooks';
import type { RecipeDraft } from '$lib/types';
import { findTimer, parseIngredient } from '$lib/parse';
import { resolveFavorites } from '$lib/server/people';

const withoutPerson = <T extends { person: unknown }>({ person: _p, ...q }: T) => q;

export const GET = ({ url, locals }) => {
	const p = url.searchParams;
	return json(
		listRecipes(locals.user!.id, {
			...withoutPerson(resolveFavorites(queryFromParams(p), locals.user!)),
			fuzzy: true,
			limit: Math.min(Number(p.get('limit') ?? 60), 200),
			offset: Number(p.get('offset') ?? 0)
		})
	);
};

/** Create a recipe: send a RecipeDraft, or {"url": "…"} to import one from a website. */
export const POST = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') throw error(400, 'Send JSON');
	let draft: RecipeDraft;
	let imageUrl: string | null = body.imageUrl ?? null;
	if (typeof body.url === 'string') {
		const s = await importFromUrl(body.url).catch((e) => { throw error(422, (e as Error).message); });
		draft = s.draft;
		imageUrl ??= s.imageUrl;
	} else {
		if (!body.name) throw error(400, 'A recipe needs a name');
		draft = { ingredients: [], steps: [], ...body };
		draft.steps = (draft.steps ?? []).map((st) => (typeof st === 'string' ? { text: st } : st)).map((st) => ({ ...st, timerSeconds: st.timerSeconds ?? findTimer(st.text ?? '') }));
		draft.ingredients = (draft.ingredients ?? []).map((i) => (typeof i === 'string' ? parseIngredient(i) : i));
	}
	const { id, slug } = saveRecipe(draft, { userId: locals.user!.id, importSource: body.url ? 'url' : 'api', externalId: body.url ?? null });
	if (imageUrl) {
		const bytes = await fetchImage(imageUrl);
		if (bytes) attachImage(id, bytes);
	}
	emit('recipe.created', { slug, name: draft.name });
	return json(getRecipe(id, locals.user!.id), { status: 201 });
};
