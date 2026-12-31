import { all } from './db';
import { foodKey, normalizeIngredient, unitFactor, unitKey } from './foods';
import { libraryVisible } from './households';
import { parseIngredient } from '$lib/parse';

/**
 * Lines that use another recipe ("1 cup [[Pesto]]"): how much of that recipe they take, and what they come down to.
 * Shopping lists, cost and nutrition all read recipes through here, so they agree.
 */

export interface RecipeLine {
	position: number;
	food: string | null;
	quantity: number | null;
	unit: string | null;
	note: string | null;
	originalText: string | null;
	/** The recipe the line uses, when it's one that can be opened up: visible, and not in the trash. */
	sub: { id: string; slug: string; name: string } | null;
	/** Whether it names another recipe at all. */
	linked: boolean;
	/** How many batches of it, and what says so: a person, its yield, or nothing (then it counts as one batch). */
	share: number;
	from: ShareSource;
	/** The same without what a person set. */
	automatic: { share: number; from: ShareSource };
}
export type ShareSource = 'set' | 'yield' | 'batch';

/** Past this many lines a recipe's sub-recipes stay as they're written: a chain of links can multiply without end. */
const MAX_LINES = 2000;

const stem = (s: string) => s.trim().toLowerCase().replace(/(?:es|s)$/, '');

/** Every amount a yield mentions: "Makes 2 cups (480 ml)" → 2 cups and 480 ml. */
function yieldAmounts(text: string): { quantity: number; unit: string | null; food: string | null }[] {
	const plain = text.slice(0, 500).replace(/[()[\]]/g, ' | ');
	return [...plain.matchAll(/(?<![\d.,/⁄½⅓⅔¼¾⅛])(?:\d|[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])[\d\s.,/⁄½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]*/g)].flatMap((m) => {
		// The parser reads a unit only when something follows it.
		const p = normalizeIngredient(parseIngredient(`${plain.slice(m.index).split('|')[0]} .`));
		return p.quantity ? [{ quantity: p.quantity, unit: p.unit ?? null, food: p.food?.replace(/[\s.]+$/, '') || null }] : [];
	});
}

/**
 * How many batches of a recipe an amount of it is: "1 cup" of a pesto that makes 2 cups is half of one. Where the
 * yield can't be compared with the amount it's one whole batch.
 */
export function batchesOf(line: { quantity?: number | null; unit?: string | null; food?: string | null }, sub: { yieldText: string | null; servings: number | null }): { share: number; from: ShareSource } {
	const q = line.quantity;
	const unit = line.unit?.trim() || null;
	const food = line.food?.trim() || '';
	if (q && q > 0) {
		if (unitKey(unit) === 'batch' || (!unit && /^(?:batch(?:es)?|recipes?)\b/i.test(food))) return { share: q, from: 'yield' };
		for (const y of yieldAmounts(sub.yieldText ?? '')) {
			if (unit && y.unit) {
				const factor = unitKey(unit) === unitKey(y.unit) ? 1 : unitFactor(unit, y.unit);
				if (factor != null) return { share: (q * factor) / y.quantity, from: 'yield' };
			}
			// "2 tortillas" of a recipe for "12 tortillas".
			if (!unit && !y.unit && y.food && (foodKey(y.food) === foodKey(food) || ` ${stem(food)}`.endsWith(` ${stem(y.food)}`))) return { share: q / y.quantity, from: 'yield' };
		}
		if (/^(?:serving|portion)s?$/i.test(unitKey(unit)) && sub.servings) return { share: q / sub.servings, from: 'yield' };
	}
	return { share: 1, from: 'batch' };
}

type Row = Omit<RecipeLine, 'sub' | 'linked' | 'share' | 'from' | 'automatic'> & {
	refShare: number | null; subId: string | null; slug: string; name: string; yieldText: string | null; servings: number | null; owner: string | null; deleted: string | null; lines: number;
};

/** A recipe's ingredient lines, each with what it uses of another recipe as far as this household may see that. */
export function recipeLines(recipeId: string, householdId: string | null | undefined): RecipeLine[] {
	return all<Row>(
		`SELECT i.position, i.food, i.quantity, i.unit, i.note, i.original_text AS originalText, i.ref_share AS refShare,
		   x.id AS subId, x.slug, x.name, x.yield_text AS yieldText, x.servings, x.household_id AS owner, x.deleted_at AS deleted,
		   (SELECT count(*) FROM recipe_ingredients n WHERE n.recipe_id = x.id) AS lines
		 FROM recipe_ingredients i LEFT JOIN recipes x ON x.id = i.ref_recipe_id WHERE i.recipe_id = ? ORDER BY i.position`, recipeId
	).map(({ refShare, subId, slug, name, yieldText, servings, owner, deleted, lines, ...line }) => {
		// A recipe without ingredients tells no more than its name does.
		const sub = subId && !deleted && lines && libraryVisible(owner, householdId) ? { id: subId, slug, name } : null;
		const automatic = sub ? batchesOf(line, { yieldText, servings }) : { share: 1, from: 'batch' as const };
		return { ...line, sub, linked: !!subId, automatic, ...(refShare ? { share: refShare, from: 'set' as const } : automatic) };
	});
}

/**
 * Go through what a recipe comes down to at a scale: each of its lines, with a line that uses another recipe replaced
 * by that recipe's own. `open` may say how much of such a line to make (1 all of it, 0 none) or null to leave it as one
 * item. A recipe isn't opened again inside itself.
 */
export function eachLine(
	recipeId: string,
	householdId: string | null | undefined,
	scale: number,
	line: (l: RecipeLine, scale: number) => void,
	open: (l: RecipeLine, scale: number) => number | null = () => 1
) {
	const known = new Map<string, RecipeLine[]>();
	const inside = new Set<string>();
	let count = 0;
	const walk = (id: string, scale: number) => {
		inside.add(id);
		let lines = known.get(id);
		if (!lines) known.set(id, (lines = recipeLines(id, householdId)));
		for (const l of lines) {
			count++;
			const part = l.sub && !inside.has(l.sub.id) && count < MAX_LINES ? open(l, scale) : null;
			if (part === null) line(l, scale);
			else if (part > 0) walk(l.sub!.id, scale * l.share * part);
		}
		inside.delete(id);
	};
	walk(recipeId, scale);
}

export interface SubRecipeUse {
	id: string;
	slug: string;
	name: string;
	share: number;
	/** Nothing says how much of it is used, so it counts as a whole batch. */
	assumed: boolean;
}

/** The recipes used by these ones, however deep, with how many batches of each. */
export function subRecipesOf(recipes: { id: string; scale: number }[], householdId: string | null | undefined): SubRecipeUse[] {
	const found = new Map<string, SubRecipeUse>();
	for (const r of recipes)
		eachLine(r.id, householdId, r.scale, () => {}, (l, scale) => {
			const s = l.sub!;
			const was = found.get(s.id);
			found.set(s.id, { ...s, share: (was?.share ?? 0) + scale * l.share, assumed: !!was?.assumed || l.from === 'batch' });
			return 1;
		});
	return [...found.values()];
}
