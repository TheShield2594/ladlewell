import { fail, redirect } from '@sveltejs/kit';
import { scrapeUrl } from '$lib/server/importers/schemaorg';
import { saveRecipe, setRecipeImage } from '$lib/server/recipes';
import { fetchImage, storeImage } from '$lib/server/images';
import { handleRecipeForm } from '$lib/server/recipe-form';
import { startImport } from '$lib/server/importers';
import { get } from '$lib/server/db';
import { parseRecipeText } from '$lib/server/text-recipe';

const validUrl = (s: string) => {
	try {
		const u = new URL(s.trim());
		return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
	} catch {
		return null;
	}
};

export const load = ({ url }) => ({ tab: url.searchParams.get('tab') ?? 'link', url: url.searchParams.get('url') ?? '' });

export const actions = {
	url: async ({ request, locals }) => {
		const f = await request.formData();
		const url = validUrl(String(f.get('url') ?? ''));
		if (!url) return fail(400, { tab: 'link', error: 'That doesn’t look like a web address.' });
		const dupe = get<{ slug: string }>('SELECT slug FROM recipes WHERE source_url = ?', url);
		if (dupe && f.get('force') !== '1') return fail(409, { tab: 'link', url, dupe: dupe.slug, error: 'You already have this one.' });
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
		if (!urls.length) return fail(400, { tab: 'bulk', error: 'Paste at least one link.' });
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
	text: async ({ request }) => {
		const f = await request.formData();
		const text = String(f.get('text') ?? '');
		if (!text.trim()) return fail(400, { tab: 'text', error: 'Paste a recipe first.' });
		return { tab: 'manual', draft: parseRecipeText(text) };
	},
	save: async ({ request, locals }) => handleRecipeForm(request, { userId: locals.user!.id })
};
