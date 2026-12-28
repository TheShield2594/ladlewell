import { createHash } from 'node:crypto';
import type { RecipeDraft } from '$lib/types';
import type { ImportedRecipe } from './types';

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
	return createHash('sha256').update(said.map((s) => (s ?? '').replace(/\s+/g, ' ').trim()).join('\n')).digest('base64url').slice(0, 12);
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
