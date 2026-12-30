import type { RecipeDraft } from './types';

/** The largest PDF read as a recipe. The page checks it before uploading, the server again on arrival. */
export const MAX_PDF_BYTES = 30 * 1024 * 1024;

/** The longest text read as one recipe, in characters: a page's source with its scripts fits, a book doesn't. */
export const MAX_PASTE = 1_000_000;

const MAX_LINES = 1000;
const MAX_LINE = 10_000;
const MAX_TEXT = 100_000;

const long = (v: unknown, most: number) => typeof v === 'string' && v.length > most;

/**
 * Whether a recipe is far past what any real one is: pages read its lines and steps every time it's shown, so one
 * of a size without limit would hold up everyone.
 */
export function recipeTooLong(d: Partial<RecipeDraft>): boolean {
	return (
		(d.ingredients?.length ?? 0) > MAX_LINES || (d.steps?.length ?? 0) > MAX_LINES || (d.notes?.length ?? 0) > MAX_LINES ||
		[d.name, d.yieldText, d.cookTemp, d.sourceUrl].some((v) => long(v, MAX_LINE)) || long(d.description, MAX_TEXT) ||
		!!d.ingredients?.some((i) => [i.food, i.unit, i.note, i.originalText, i.section, i.refName].some((v) => long(v, MAX_LINE))) ||
		!!d.steps?.some((s) => long(s.text, MAX_TEXT) || long(s.section, MAX_LINE)) ||
		!!d.notes?.some((n) => long(n.text, MAX_TEXT) || long(n.title, MAX_LINE))
	);
}
