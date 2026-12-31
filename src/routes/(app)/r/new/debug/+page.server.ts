import { parse as parseHtml } from 'node-html-parser';
import { extractFromHtml, fetchPage, findRecipeNodes, parseJsonLd } from '$lib/server/importers/schemaorg';
import { translate } from '$lib/i18n/core';

/** Scraper debug: show what a page offers (JSON-LD blocks, recipe nodes, microdata) and what Ladlewell makes of it. */
export const load = async ({ url, locals, request }) => {
	const target = url.searchParams.get('url')?.trim() ?? '';
	const from = request.headers.get('sec-fetch-site');
	// Only asked for from here: a link elsewhere puts the address in the box, and Check fetches it.
	if (!target || from === 'cross-site' || from === 'same-site') return { target, result: null };
	try {
		const u = new URL(target);
		if (!/^https?:$/.test(u.protocol)) throw new Error(translate(locals.locale, 'Only http and https links.'));
		const res = await fetchPage(u.href, { publicOnly: !locals.user?.isAdmin }); // it shows what's there, which is for admins to see of the server's own network
		const html = res.body.toString('utf8');
		const root = parseHtml(html, { blockTextElements: { script: true, style: false } });
		const blocks = root.querySelectorAll('script[type="application/ld+json"]').map((s) => {
			const raw = s.text.trim();
			try {
				const json = parseJsonLd(raw);
				return { ok: true, recipes: findRecipeNodes(json).length, text: JSON.stringify(json, null, 2).slice(0, 20000) };
			} catch (e) {
				return { ok: false, recipes: 0, text: `${translate(locals.locale, 'Broken JSON: {message}', { message: (e as Error).message })}\n\n${raw.slice(0, 4000)}` };
			}
		});
		let parsed: unknown = null;
		let parseError: string | null = null;
		try {
			parsed = extractFromHtml(html, res.url);
		} catch (e) {
			parseError = (e as Error).message;
		}
		return {
			target,
			result: {
				status: res.status,
				finalUrl: res.url,
				title: root.querySelector('title')?.text.trim() ?? '',
				bytes: res.body.length,
				blocks,
				microdata: root.querySelectorAll('[itemtype*="schema.org/Recipe"]').length,
				parsed: parsed ? JSON.stringify(parsed, null, 2) : null,
				parseError
			}
		};
	} catch (e) {
		return { target, result: null, error: (e as Error).message };
	}
};
