import de from './de.json';
import es from './es.json';
import fr from './fr.json';
import it from './it.json';
import nl from './nl.json';
import pt from './pt.json';

/**
 * Translations use the English text as the key: `t('Add to list')`.
 * Placeholders are `{name}`: `t('{n} recipes', { n })`. A missing translation falls back to English.
 * Catalogs live next to this file; `npm run i18n` lists keys that are missing from them.
 */
export const LOCALES = [
	{ code: 'en', name: 'English' },
	{ code: 'de', name: 'Deutsch' },
	{ code: 'es', name: 'Español' },
	{ code: 'fr', name: 'Français' },
	{ code: 'it', name: 'Italiano' },
	{ code: 'nl', name: 'Nederlands' },
	{ code: 'pt', name: 'Português' }
] as const;
export type Locale = (typeof LOCALES)[number]['code'];

const catalogs: Record<string, Record<string, string>> = { de, es, fr, it, nl, pt };
export const isLocale = (l: unknown): l is Locale => LOCALES.some((x) => x.code === l);

export type Params = Record<string, string | number | null | undefined>;

export function translate(locale: string | null | undefined, key: string, params?: Params): string {
	const s = (locale && catalogs[locale]?.[key]) || key;
	return params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m) + '') : s;
}

/** Best match from an Accept-Language header. */
export function fromAcceptLanguage(header: string | null): Locale {
	for (const part of (header ?? '').split(',')) {
		const code = part.split(';')[0].trim().toLowerCase().split('-')[0];
		if (isLocale(code)) return code;
	}
	return 'en';
}
