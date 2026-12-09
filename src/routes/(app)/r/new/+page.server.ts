import { fail, redirect } from '@sveltejs/kit';
import { extractFromHtml, findRecipeNodes, normalizeSchemaRecipe, scrapeUrl } from '$lib/server/importers/schemaorg';
import { aiEnabled, recipeFromImages, recipeFromPrompt, recipeFromText } from '$lib/server/ai';
import { sniffImage, MIME } from '$lib/server/images';
import { saveRecipe, setRecipeImage } from '$lib/server/recipes';
import { fetchImage, storeImage } from '$lib/server/images';
import { handleRecipeForm } from '$lib/server/recipe-form';
import { startImport } from '$lib/server/importers';
import { get } from '$lib/server/db';
import { parseRecipeText } from '$lib/server/text-recipe';
import { translate } from '$lib/i18n/core';

const validUrl = (s: string) => {
	try {
		const u = new URL(s.trim());
		return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
	} catch {
		return null;
	}
};

export const load = ({ url }) => ({ tab: url.searchParams.get('tab') ?? 'link', url: url.searchParams.get('url') ?? '', ai: aiEnabled() });

/** Pasted JSON-LD or a page's HTML source goes through the same reader as links; anything else is plain text. */
function fromPaste(text: string) {
	const t = text.trim();
	if (t.startsWith('{') || t.startsWith('[')) {
		try {
			const node = findRecipeNodes(JSON.parse(t))[0];
			if (node) return normalizeSchemaRecipe(node);
		} catch {
			/* not JSON after all */
		}
	}
	if (/<(html|body|div|script|article|li|p)[\s>]/i.test(t)) {
		try {
			const { draft } = extractFromHtml(t, 'https://pasted.invalid/');
			if (draft.ingredients.length || draft.steps.length) return { ...draft, sourceUrl: null };
		} catch {
			/* fall through to text */
		}
		return parseRecipeText(t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'));
	}
	return parseRecipeText(t);
}

export const actions = {
	url: async ({ request, locals }) => {
		const f = await request.formData();
		const url = validUrl(String(f.get('url') ?? ''));
		if (!url) return fail(400, { tab: 'link', error: translate(locals.locale, 'That doesn’t look like a web address.') });
		const dupe = get<{ slug: string }>('SELECT slug FROM recipes WHERE source_url = ?', url);
		if (dupe && f.get('force') !== '1') return fail(409, { tab: 'link', url, dupe: dupe.slug, error: translate(locals.locale, 'You already have this one.') });
		let scraped;
		try {
			scraped = await scrapeUrl(url);
		} catch (e) {
			return fail(422, { tab: 'link', url, error: (e as Error).message });
		}
		const { id, slug } = saveRecipe(scraped.draft, { userId: locals.user!.id, importSource: 'url', externalId: url });
		if (scraped.imageUrl) {
			const bytes = await fetchImage(scraped.imageUrl);
			const name = bytes && storeImage(id, bytes);
			if (name) setRecipeImage(id, name);
		}
		throw redirect(303, `/r/${slug}?imported=1`);
	},
	bulk: async ({ request, locals }) => {
		const f = await request.formData();
		const urls = [...new Set(String(f.get('urls') ?? '').split(/\s+/).map(validUrl).filter(Boolean) as string[])];
		if (!urls.length) return fail(400, { tab: 'bulk', error: translate(locals.locale, 'Paste at least one link.') });
		const id = startImport(
			() => ({
				source: 'url',
				recipes: (async function* () {
					for (const url of urls) {
						try {
							const s = await scrapeUrl(url);
							yield { externalId: url, draft: s.draft, image: s.imageUrl ? () => fetchImage(s.imageUrl!) : null };
						} catch (e) {
							yield { externalId: url, draft: { name: '', ingredients: [], steps: [] }, image: null, error: `${url}: ${(e as Error).message}` } as never;
						}
					}
				})()
			}),
			'url',
			locals.user!.id,
			{ duplicates: 'skip', includeMealPlan: false, includePantry: false, includeShopping: false }
		);
		throw redirect(303, `/import/${id}`);
	},
	text: async ({ request, locals }) => {
		const f = await request.formData();
		const text = String(f.get('text') ?? '');
		if (!text.trim()) return fail(400, { tab: 'text', error: translate(locals.locale, 'Paste a recipe first.') });
		if (f.get('ai') === '1') {
			try {
				return { tab: 'manual', draft: await recipeFromText(text) };
			} catch (e) {
				return fail(400, { tab: 'text', error: (e as Error).message });
			}
		}
		return { tab: 'manual', draft: fromPaste(text) };
	},
	photo: async ({ request, locals }) => {
		const f = await request.formData();
		const images: { bytes: Uint8Array; mime: string }[] = [];
		for (const file of f.getAll('photos')) {
			if (!(file instanceof File) || !file.size) continue;
			const bytes = new Uint8Array(await file.arrayBuffer());
			const ext = sniffImage(bytes);
			if (ext) images.push({ bytes, mime: MIME[ext] });
		}
		if (!images.length) return fail(400, { tab: 'photo', error: translate(locals.locale, 'Add a photo (JPEG, PNG or WebP).') });
		try {
			return { tab: 'manual', draft: await recipeFromImages(images.slice(0, 6)) };
		} catch (e) {
			return fail(400, { tab: 'photo', error: (e as Error).message });
		}
	},
	ask: async ({ request, locals }) => {
		const prompt = String((await request.formData()).get('prompt') ?? '').trim();
		if (!prompt) return fail(400, { tab: 'ask', error: translate(locals.locale, 'Say what you’d like to cook.') });
		try {
			return { tab: 'manual', draft: { ...(await recipeFromPrompt(prompt)), tags: ['ai'] } };
		} catch (e) {
			return fail(400, { tab: 'ask', prompt, error: (e as Error).message });
		}
	},
	save: async ({ request, locals }) => handleRecipeForm(request, { userId: locals.user!.id, locale: locals.locale })
};
