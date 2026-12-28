/**
 * Each language's catalog as a file of its own, named after its content and so cached for good: a page only says
 * which one it needs. The server translates from core.ts; the browser loads its one catalog here before it takes over.
 */
const urls = import.meta.glob<string>('./*.json', { eager: true, query: '?url', import: 'default' });

/** Where a language's catalog is, or null for English, whose text is the key. */
export const catalogUrl = (locale: string | null | undefined): string | null => urls[`./${locale}.json`] ?? null;

const loaded = new Map<string, Record<string, string>>();
export const loadedCatalog = (locale: string) => loaded.get(locale);

/** Fetch a language's catalog, once. Without it the page is in English until the next one asks again. */
export async function loadCatalog(locale: string): Promise<void> {
	const url = catalogUrl(locale);
	if (!url || loaded.has(locale)) return;
	try {
		const res = await fetch(url);
		if (res.ok) loaded.set(locale, await res.json());
	} catch {
		/* no connection, and never opened in this language before */
	}
}
