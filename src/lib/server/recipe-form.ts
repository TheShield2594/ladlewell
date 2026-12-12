import { fail, redirect } from '@sveltejs/kit';
import type { RecipeDraft } from '$lib/types';
import { attachImage, saveRecipe } from './recipes';
import { fetchImage } from './images';
import { emit } from './webhooks';
import { translate } from '$lib/i18n/core';

export async function handleRecipeForm(request: Request, opts: { id?: string; userId: string; locale?: string | null }) {
	const f = await request.formData();
	let draft: RecipeDraft;
	try {
		draft = JSON.parse(String(f.get('recipe') ?? ''));
	} catch {
		return fail(400, { error: translate(opts.locale, 'Something went wrong reading the form. Try again.') });
	}
	if (!draft.name?.trim()) return fail(400, { error: translate(opts.locale, 'Give the recipe a name.') });
	const { id, slug } = saveRecipe(draft, { id: opts.id, userId: opts.userId, importSource: opts.id ? undefined : String(f.get('source') || '') || null });

	const file = f.get('image');
	let bytes: Uint8Array | null = null;
	if (file instanceof File && file.size > 0) bytes = new Uint8Array(await file.arrayBuffer());
	else if (f.get('imageUrl')) bytes = await fetchImage(String(f.get('imageUrl')));
	if (bytes) attachImage(id, bytes);
	emit(opts.id ? 'recipe.updated' : 'recipe.created', { slug, name: draft.name });
	throw redirect(303, `/r/${slug}`);
}
