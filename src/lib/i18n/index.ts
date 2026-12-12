/** Translations: English text is the key. See catalog.ts for how the browser gets its one catalog. */
import { page } from '$app/state';
import { isLocale, setActiveLookup, translate, type Locale, type Params } from './catalog';

export * from './catalog';

/** The current page's language (set per person, else from the browser). Safe during server rendering. */
export const locale = (): Locale => {
	const l = (page.data as { locale?: string } | undefined)?.locale;
	return isLocale(l) ? l : 'en';
};

/** In the browser, the active catalog is the one the root layout put in `page.data`, in the page's own language. */
setActiveLookup((lang, key) => {
	const data = page.data as { locale?: string; catalog?: Record<string, string> } | undefined;
	return data?.locale === lang ? data?.catalog?.[key] : undefined;
});

export const t = (key: string, params?: Params) => translate(locale(), key, params);

/** Singular/plural pick: `tn('{n} recipe', '{n} recipes', n)`. Both forms are keys. */
export const tn = (one: string, other: string, n: number, params?: Params) => t(n === 1 ? one : other, { n, ...params });
