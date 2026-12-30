import { fail, redirect } from '@sveltejs/kit';
import { extractFromHtml, parseJsonLd, recipesIn, normalizeSchemaRecipe } from '$lib/server/importers/schemaorg';
import { importFromUrl } from '$lib/server/importers/video';
import { aiEnabled, forPerson, recipeFromImages, recipeFromPrompt, recipeFromText } from '$lib/server/ai';
import { sniffImage, MIME } from '$lib/server/images';
import { slugForSource } from '$lib/server/recipes';
import { addRecipeFromLink } from '$lib/server/recipe-link';
import { fetchImage } from '$lib/server/images';
import { handleRecipeForm } from '$lib/server/recipe-form';
import { importsFull, startImport } from '$lib/server/importers';
import { parseRecipeText } from '$lib/server/text-recipe';
import { limitBody } from '$lib/server/body-limit';
import { MAX_PASTE, MAX_PDF_BYTES } from '$lib/limits';
import { PdfError, pdfToText, type PdfProblem } from '$lib/server/pdf-text';
import { localT } from '$lib/i18n/core';
import { form } from '$lib/server/form';
import { sharedImport } from '$lib/share-target';

const validUrl = (s: string) => {
	try {
		const u = new URL(s.trim());
		return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
	} catch {
		return null;
	}
};

/**
 * `tab` and `url` pre-fill the page. The phone's Share menu (the manifest's share_target) and the bookmarklet
 * land here too, with `title`/`text`/`url` or `go=1`: words are pasted, and a link is put in the box.
 * The link is imported straight away only when the person opened this page themselves (the Share menu, the
 * address bar or a link on this site); one followed from another site waits for them to press Import, so a
 * page elsewhere can't add recipes to someone's library.
 */
export const load = ({ url, request }) => {
	const p = url.searchParams;
	const ai = aiEnabled();
	const site = request.headers.get('sec-fetch-site');
	// `wait`: another site sent them here before they signed in, see hooks.server.ts.
	const ownNavigation = (site === 'none' || site === 'same-origin') && !p.has('wait');
	// The Share menu leaves out fields it has nothing for, so a launch may carry only `url`.
	if (p.has('title') || p.has('text') || p.get('go') === '1' || (p.has('url') && ownNavigation)) {
		const shared = sharedImport({ url: p.get('url'), text: p.get('text'), title: p.get('title') });
		if (shared && 'url' in shared) return { tab: 'link', url: shared.url, text: '', go: ownNavigation, ai };
		if (shared) return { tab: 'text', url: '', text: shared.text, go: false, ai };
	}
	return { tab: p.get('tab') ?? 'link', url: p.get('url') ?? '', text: '', go: false, ai };
};

/** HTML without its scripts and styles. One that's never closed is left as it is. */
function withoutCode(html: string) {
	let out = '';
	let from = 0;
	const open = /<(script|style)/gi;
	const unclosed = new Set<string>();
	for (let m = open.exec(html); m; m = open.exec(html)) {
		const tag = m[1].toLowerCase();
		if (unclosed.has(tag)) continue;
		const close = new RegExp(`</${tag}>`, 'gi');
		close.lastIndex = m.index;
		if (!close.exec(html)) {
			unclosed.add(tag);
			continue;
		}
		out += html.slice(from, m.index);
		from = open.lastIndex = close.lastIndex;
	}
	return out + html.slice(from);
}

/** Pasted JSON-LD or a page's HTML source goes through the same reader as links; anything else is plain text. */
function fromPaste(text: string) {
	const t = text.trim();
	if (t.startsWith('{') || t.startsWith('[')) {
		try {
			const node = recipesIn(parseJsonLd(t))[0];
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
		return parseRecipeText(withoutCode(t).replace(/<(br|\/p|\/li|\/h\d|\/div)[^<>]*>/gi, '\n').replace(/<[^<>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'));
	}
	return parseRecipeText(t);
}

/** Links one bulk import takes: each is a page to fetch. */
const MAX_LINKS = 500;

export const actions = {
	url: async ({ request, locals }) => {
		const f = await form(request);
		const t = localT(locals);
		const url = validUrl(f.text('url'));
		if (!url) return fail(400, { tab: 'link', error: t('That doesn’t look like a web address.') });
		const dupe = slugForSource(url, locals.user!.householdId);
		if (dupe && f.text('force') !== '1') return fail(409, { tab: 'link', url, dupe, error: t('You already have this one.') });
		let slug: string;
		try {
			({ slug } = await addRecipeFromLink(url, locals.user!.id, { locale: locals.locale }));
		} catch (e) {
			return fail(422, { tab: 'link', url, error: (e as Error).message });
		}
		throw redirect(303, `/r/${slug}?imported=1`);
	},
	bulk: async ({ request, locals }) => {
		const f = await form(request);
		const t = localT(locals);
		const urls = [...new Set(f.text('urls').split(/\s+/).map(validUrl).filter(Boolean) as string[])];
		if (!urls.length) return fail(400, { tab: 'bulk', error: t('Paste at least one link.') });
		if (urls.length > MAX_LINKS) return fail(400, { tab: 'bulk', error: t('That’s too many links at once. Import up to {n}.', { n: MAX_LINKS }) });
		if (importsFull(locals.user!.id)) return fail(429, { tab: 'bulk', error: t('An import of yours is still running. Wait for it to finish.') });
		const id = startImport(
			() => ({
				source: 'url',
				recipes: (async function* () {
					for (const url of urls) {
						try {
							const s = await importFromUrl(url, (text) => forPerson(locals.user!.id, locals.locale, () => recipeFromText(text)));
							yield { externalId: url, draft: s.draft, image: s.imageUrl ? () => fetchImage(s.imageUrl!) : null };
						} catch (e) {
							yield { failed: `${url}: ${(e as Error).message}` };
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
		const f = await form(request);
		const t = localT(locals);
		const text = f.text('text');
		if (!text.trim()) return fail(400, { tab: 'text', error: t('Paste a recipe first.') });
		if (text.length > MAX_PASTE) return fail(413, { tab: 'text', error: t('That’s too long to be one recipe.') });
		if (f.text('ai') === '1') {
			try {
				return { tab: 'manual', draft: await forPerson(locals.user!.id, locals.locale, () => recipeFromText(text)) };
			} catch (e) {
				return fail(400, { tab: 'text', error: (e as Error).message });
			}
		}
		return { tab: 'manual', draft: fromPaste(text) };
	},
	pdf: async ({ request, locals }) => {
		const t = localT(locals);
		// Turned away before it is read into memory; the extra is the form around the file.
		const limited = limitBody(request, MAX_PDF_BYTES + 64 * 1024);
		if (!limited) return fail(413, { tab: 'text', error: t('That PDF is too long to be one recipe.') });
		const f = await form(limited);
		const file = f.files('pdf')[0];
		if (!file?.size) return fail(400, { tab: 'text', error: t('Choose a file.') });
		const why: Record<PdfProblem, string> = {
			unreadable: t('That file couldn’t be read as a PDF.'),
			locked: t('That PDF is locked with a password.'),
			scan: t('That PDF is a picture of a page, with no text in it. Take a screenshot and use “From a photo” instead.'),
			long: t('That PDF is too long to be one recipe.')
		};
		try {
			const text = await pdfToText(new Uint8Array(await file.arrayBuffer()));
			return { tab: 'manual', draft: f.text('ai') === '1' ? await forPerson(locals.user!.id, locals.locale, () => recipeFromText(text)) : parseRecipeText(text) };
		} catch (e) {
			return fail(400, { tab: 'text', error: e instanceof PdfError ? why[e.problem] : (e as Error).message });
		}
	},
	photo: async ({ request, locals }) => {
		const f = await form(request);
		const t = localT(locals);
		const images: { bytes: Uint8Array; mime: string }[] = [];
		for (const file of f.files('photos')) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			const ext = sniffImage(bytes);
			if (ext) images.push({ bytes, mime: MIME[ext] });
		}
		if (!images.length) return fail(400, { tab: 'photo', error: t('Add a photo (JPEG, PNG or WebP).') });
		try {
			return { tab: 'manual', draft: await forPerson(locals.user!.id, locals.locale, () => recipeFromImages(images.slice(0, 6))) };
		} catch (e) {
			return fail(400, { tab: 'photo', error: (e as Error).message });
		}
	},
	ask: async ({ request, locals }) => {
		const t = localT(locals);
		const prompt = (await form(request)).trimmed('prompt');
		if (!prompt) return fail(400, { tab: 'ask', error: t('Say what you’d like to cook.') });
		try {
			return { tab: 'manual', draft: { ...(await forPerson(locals.user!.id, locals.locale, () => recipeFromPrompt(prompt))), tags: ['ai'] } };
		} catch (e) {
			return fail(400, { tab: 'ask', prompt, error: (e as Error).message });
		}
	},
	save: async ({ request, locals }) => handleRecipeForm(request, { userId: locals.user!.id, locale: locals.locale })
};
