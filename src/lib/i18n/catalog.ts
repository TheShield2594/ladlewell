/**
 * Translations use the English text as the key: `t('Add to list')`.
 * Placeholders are `{name}`: `t('{n} recipes', { n })`. A missing translation falls back to English.
 *
 * The browser-safe core of i18n: the locale list, placeholder filling and `translate()` against
 * whatever this runtime holds. No catalog JSON is imported here — core.ts (server only) installs the
 * full static set, index.ts installs a lookup into the one catalog the root layout ships in `page.data`.
 * That is what keeps the other languages out of the client bundle.
 */

export const LOCALES = [
	{ code: 'en', name: 'English' },
	{ code: 'de', name: 'Deutsch' },
	{ code: 'es', name: 'Español' },
	{ code: 'fr', name: 'Français' },
	{ code: 'it', name: 'Italiano' },
	{ code: 'nl', name: 'Nederlands' },
	{ code: 'pt', name: 'Português' },
	{ code: 'pl', name: 'Polski' },
	{ code: 'cs', name: 'Čeština' },
	{ code: 'hu', name: 'Magyar' },
	{ code: 'sv', name: 'Svenska' },
	{ code: 'da', name: 'Dansk' },
	{ code: 'nb', name: 'Norsk bokmål' },
	{ code: 'uk', name: 'Українська' },
	{ code: 'ja', name: '日本語' },
	{ code: 'zh', name: '简体中文' }
] as const;
export type Locale = (typeof LOCALES)[number]['code'];

export type Params = Record<string, string | number | null | undefined>;

export const isLocale = (l: unknown): l is Locale => LOCALES.some((x) => x.code === l);

/** Fill `{name}` placeholders: `fill('{n} recipes', { n })`. */
export const fill = (s: string, params?: Params): string =>
	params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m) + '') : s;

/** Best match from an Accept-Language header. */
export function fromAcceptLanguage(header: string | null): Locale {
	for (const part of (header ?? '').split(',')) {
		const lang = part.split(';')[0].trim().toLowerCase().split('-')[0];
		// Norwegian comes as no, nb or nn; Bokmål is the catalog.
		const code = lang === 'no' || lang === 'nn' ? 'nb' : lang;
		if (isLocale(code)) return code;
	}
	return 'en';
}

/** The full catalog set, present only where core.ts has been imported: the server. */
let serverCatalogs: Record<string, Record<string, string>> | undefined;
export const setServerCatalogs = (catalogs: Record<string, Record<string, string>>) => {
	serverCatalogs = catalogs;
};

/** The browser's lookup into the active catalog, installed by index.ts, which owns the page state. */
let activeLookup: ((locale: string, key: string) => string | undefined) | undefined;
export const setActiveLookup = (fn: (locale: string, key: string) => string | undefined) => {
	activeLookup = fn;
};

/**
 * Translate against what this runtime holds: every catalog on the server, the page's own in the
 * browser, and the English key when neither has the entry.
 */
export function translate(locale: string | null | undefined, key: string, params?: Params): string {
	const s = (locale && (serverCatalogs ? serverCatalogs[locale]?.[key] : activeLookup?.(locale, key))) || key;
	return fill(s, params);
}
