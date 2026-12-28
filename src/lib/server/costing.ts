import { NO_FACTS, estimate, type Estimate, type EstimateLine } from '$lib/costing';
import { foodFacts, physicalUnit } from './foods';
import { eachLine } from './sub-recipes';
import { siteSettings } from './settings';

/** The currency prices are in (an ISO 4217 code), set in Settings → Site. */
export const currency = () => siteSettings().currency;

/**
 * A recipe's estimated cost and nutrition from its ingredient lines and the food records. A line that uses another
 * recipe counts as that recipe's own ingredients, as much of them as it takes. Every line counts toward "n of total";
 * lines that name no food, or a recipe that can't be looked into, are never covered.
 */
export function recipeEstimate(r: { id: string; servings?: number | null; householdId: string | null }): Estimate {
	const lines: EstimateLine[] = [];
	eachLine(r.id, r.householdId, 1, (l, scale) => {
		const food = l.food?.trim();
		if (food && !l.linked) lines.push({ quantity: l.quantity && l.quantity * scale, unit: physicalUnit(l.unit), facts: foodFacts(food) });
		else if (food || l.originalText?.trim() || l.linked) lines.push({ quantity: null, unit: null, facts: NO_FACTS });
	});
	return estimate(lines, r.servings);
}
