import { importFromUrl } from './importers/video';
import { forPerson, recipeFromText } from './ai';
import { fetchImage } from './images';
import { attachImage, saveRecipe } from './recipes';
import { emitRecipe, recipeOwner } from './webhooks';

/**
 * Add the recipe on a web page, with its photo (or the one given), and tell webhooks. The app's Import and the API
 * both come here. Throws with a message for the person when the page has no recipe to read; nothing is saved then.
 */
export async function addRecipeFromLink(url: string, userId: string, opts: { imageUrl?: string | null; locale?: string | null } = {}): Promise<{ id: string; slug: string }> {
	const { draft, imageUrl } = await importFromUrl(url, (text) => forPerson(userId, opts.locale, () => recipeFromText(text)));
	const saved = saveRecipe(draft, { userId, importSource: 'url', externalId: url });
	const photo = opts.imageUrl ?? imageUrl;
	const bytes = photo ? await fetchImage(photo) : null;
	if (bytes) attachImage(saved.id, bytes);
	emitRecipe('recipe.created', recipeOwner(saved.id), { slug: saved.slug, name: draft.name });
	return saved;
}
