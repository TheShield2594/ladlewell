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
import { setServerCatalogs, translate } from './catalog';
import type { Params } from './catalog';

/**
 * The server's half of i18n: every catalog, statically imported, so `translate()` (re-exported from
 * catalog.ts) can speak any language on the server — see `npm run i18n` for keys a catalog is missing.
 * The browser goes through index.ts and never reaches this file, which is what keeps the other
 * fourteen catalogs out of the client bundle.
 */
const catalogs: Record<string, Record<string, string>> = { de, es, fr, it, nl, pt, pl, sv, da, nb, cs, hu, uk, ja, zh };
setServerCatalogs(catalogs);

/** One locale's catalog, as the root layout ships it in `page.data`. English: none — the key is the text. */
export const catalogFor = (locale: string | null | undefined): Record<string, string> => (locale && catalogs[locale]) || {};

export * from './catalog';

/** `translate` bound to the locale of the request being handled: `const t = localT(locals)` in a load or action. */
export function localT(locals: App.Locals): (key: string, params?: Params) => string {
	return (key, params) => translate(locals.locale, key, params);
}
