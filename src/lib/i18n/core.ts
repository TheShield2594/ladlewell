import de from './de.json';
import es from './es.json';
import fr from './fr.json';
import it from './it.json';
import nl from './nl.json';
import pt from './pt.json';
import pl from './pl.json';
import sv from './sv.json';
import da from './da.json';
import nb from './nb.json';
import cs from './cs.json';
import hu from './hu.json';
import uk from './uk.json';
import ja from './ja.json';
import zh from './zh.json';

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

const catalogs: Record<string, Record<string, string>> = { de, es, fr, it, nl, pt, pl, sv, da, nb, cs, hu, uk, ja, zh };
export const isLocale = (l: unknown): l is Locale => LOCALES.some((x) => x.code === l);

export type Params = Record<string, string | number | null | undefined>;

export function translate(locale: string | null | undefined, key: string, params?: Params): string {
	const s = (locale && catalogs[locale]?.[key]) || key;
	return params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m) + '') : s;
}

/** `translate` bound to the locale of the request being handled: `const t = localT(locals)` in a load or action. */
export function localT(locals: App.Locals): (key: string, params?: Params) => string {
	return (key, params) => translate(locals.locale, key, params);
}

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
