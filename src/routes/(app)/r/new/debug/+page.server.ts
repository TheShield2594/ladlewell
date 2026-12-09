import { parse as parseHtml } from 'node-html-parser';
import { extractFromHtml, findRecipeNodes } from '$lib/server/importers/schemaorg';
import { translate } from '$lib/i18n/core';

/** Scraper debug: show what a page offers (JSON-LD blocks, recipe nodes, microdata) and what Ladlewell makes of it. */
export const load = async ({ url, locals }) => {
	const target = url.searchParams.get('url')?.trim() ?? '';
	if (!target) return { target, result: null };
	try {
		const u = new URL(target);
		if (!/^https?:$/.test(u.protocol)) throw new Error(translate(locals.locale, 'Only http and https links.'));
		const res = await fetch(u, {
			headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', accept: 'text/html' },
			redirect: 'follow',
			signal: AbortSignal.timeout(20000)
		});
		const html = await res.text();
		const root = parseHtml(html, { blockTextElements: { script: true, style: false } });
		const blocks = root.querySelectorAll('script[type="application/ld+json"]').map((s) => {
			const raw = s.text.trim();
			try {
				const json = JSON.parse(raw.replace(/^\s*<!--|-->\s*$/g, ''));
				return { ok: true, recipes: findRecipeNodes(json).length, text: JSON.stringify(json, null, 2).slice(0, 20000) };
			} catch (e) {
				return { ok: false, recipes: 0, text: `${translate(locals.locale, 'Broken JSON: {message}', { message: (e as Error).message })}\n\n${raw.slice(0, 4000)}` };
			}
		});
		let parsed: unknown = null;
		let parseError: string | null = null;
		try {
			parsed = extractFromHtml(html, res.url || target);
		} catch (e) {
			parseError = (e as Error).message;
		}
		return {
			target,
			result: {
				status: res.status,
				finalUrl: res.url,
				title: root.querySelector('title')?.text.trim() ?? '',
				bytes: html.length,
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
