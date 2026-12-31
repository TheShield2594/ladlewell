import { fail, redirect } from '@sveltejs/kit';
import type { RecipeDraft } from '$lib/types';
import { attachImage, saveRecipe } from './recipes';
import { get } from './db';
import { fetchImage } from './images';
import { emitRecipe, recipeOwner } from './webhooks';
import { translate } from '$lib/i18n/core';
import { recipeTooLong } from '$lib/limits';

export async function handleRecipeForm(request: Request, opts: { id?: string; userId: string; locale?: string | null }) {
	const f = await request.formData();
	let draft: RecipeDraft;
	try {
		draft = JSON.parse(String(f.get('recipe') ?? ''));
	} catch {
		return fail(400, { error: translate(opts.locale, 'Something went wrong reading the form. Try again.') });
	}
	if (!draft.name?.trim()) return fail(400, { error: translate(opts.locale, 'Give the recipe a name.') });
	if (recipeTooLong(draft)) return fail(413, { error: translate(opts.locale, 'That’s too long to be one recipe.') });
	// The editor says which version it started from. If that isn't the latest, someone else (or another tab) saved in
	// between: say so, with the version there is now, and a second save that names that one goes through.
	const from = f.get('updatedAt');
	const now = opts.id && from ? get<{ updated_at: string }>('SELECT updated_at FROM recipes WHERE id = ?', opts.id)?.updated_at : null;
	if (now && now !== from) return fail(409, { conflict: now, error: translate(opts.locale, 'Someone else saved this recipe while you were editing it. Saving again replaces their version with yours; theirs stays in the recipe’s edit history.') });
	const { id, slug } = saveRecipe(draft, { id: opts.id, userId: opts.userId, importSource: opts.id ? undefined : String(f.get('source') || '') || null });

	const file = f.get('image');
	let bytes: Uint8Array | null = null;
	if (file instanceof File && file.size > 0) bytes = new Uint8Array(await file.arrayBuffer());
	else if (f.get('imageUrl')) bytes = await fetchImage(String(f.get('imageUrl')));
	if (bytes) attachImage(id, bytes);
	emitRecipe(opts.id ? 'recipe.updated' : 'recipe.created', recipeOwner(id), { slug, name: draft.name });
	throw redirect(303, `/r/${slug}`);
}
