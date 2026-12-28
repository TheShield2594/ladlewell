import { createHash } from 'node:crypto';
import type { RecipeDraft } from '$lib/types';
import type { ImportedRecipe } from './types';

const tidy = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * What a recipe says, in short. It goes by the lines as they were written, not by how they were read, so a better
 * ingredient parser doesn't turn a recipe into another one.
 */
function fingerprint(d: RecipeDraft): string {
	const said = [
		d.sourceUrl, d.description,
		...d.ingredients.map((i) => i.originalText || [i.quantity, i.unit, i.food, i.note].filter(Boolean).join(' ')),
		...d.steps.map((s) => s.text)
	];
	return createHash('sha256').update(said.map(tidy).join('\n')).digest('base64url').slice(0, 12);
}

const lines = (d: Pick<RecipeDraft, 'ingredients' | 'steps'>) => JSON.stringify([
	d.ingredients.map((i) => tidy(i.originalText || [i.quantity, i.unit, i.food, i.note].filter(Boolean).join(' '))),
	d.steps.map((s) => tidy(s.text))
]);
const samePage = (a: Pick<RecipeDraft, 'sourceUrl'>, b: Pick<RecipeDraft, 'sourceUrl'>) => (a.sourceUrl ?? '') === (b.sourceUrl ?? '');
/**
 * How surely a recipe saved here under an older id, with the same name, is this one: it says the same ('same'), it may
 * have been edited since ('maybe'), or it comes from another page (null).
 */
export function likeness(d: RecipeDraft, here: Pick<RecipeDraft, 'sourceUrl' | 'ingredients' | 'steps'>): 'same' | 'maybe' | null {
	if (lines(d) === lines(here) && (samePage(d, here) || !d.sourceUrl || !here.sourceUrl)) return 'same';
	return samePage(d, here) ? 'maybe' : null;
}

/** An id for a recipe whose app gives it none: its title and what it says. The same recipe met twice is still one. */
export const contentId = (d: RecipeDraft) => `${d.name} ${fingerprint(d)}`;

/**
 * Ids for the recipes of one file whose app gives them none. The page a recipe came from is the best one, since it stays
 * when the recipe is edited; when several recipes name the same page, or there is none, it's what the recipe says.
 */
export function identify(items: { draft: RecipeDraft; link?: string | null }[]): Pick<ImportedRecipe, 'externalId' | 'formerIds'>[] {
	const byLink = new Map<string, Set<string>>();
	const own = items.map(({ draft, link }) => {
		const id = contentId(draft);
		if (link) byLink.set(link, (byLink.get(link) ?? new Set()).add(id));
		return id;
	});
	return items.map(({ draft, link }, n) => {
		const externalId = link && byLink.get(link)!.size === 1 ? link : own[n];
		return { externalId, formerIds: [link, own[n], draft.name].filter((id): id is string => !!id && id !== externalId) };
	});
}
