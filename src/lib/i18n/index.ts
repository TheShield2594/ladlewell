/** Translations: English text is the key. See core.ts. */
import { page } from '$app/state';
import { isLocale, translate, type Locale, type Params } from './core';

export * from './core';

/** The current page's language (set per person, else from the browser). Safe during server rendering. */
export const locale = (): Locale => {
	const l = (page.data as { locale?: string } | undefined)?.locale;
	return isLocale(l) ? l : 'en';
};

export const t = (key: string, params?: Params) => translate(locale(), key, params);

/** Singular/plural pick: `tn('{n} recipe', '{n} recipes', n)`. Both forms are keys. */
export const tn = (one: string, other: string, n: number, params?: Params) => t(n === 1 ? one : other, { n, ...params });

