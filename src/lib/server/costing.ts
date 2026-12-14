import { NO_FACTS, estimate, type Estimate } from '$lib/costing';
import { foodFacts, physicalUnit } from './foods';
import { siteSettings } from './settings';
import type { Ingredient } from '$lib/types';

/** The currency prices are in (an ISO 4217 code), set in Settings → Site. */
export const currency = () => siteSettings().currency;

/**
 * A recipe's estimated cost and nutrition from its ingredient lines and the food records.
 * Every line counts toward "n of total"; lines that use another recipe, or name no food, are never covered.
 */
export function recipeEstimate(r: { ingredients: Ingredient[]; servings?: number | null }): Estimate {
	const lines = r.ingredients
		.filter((i) => i.food?.trim() || i.originalText?.trim() || i.refSlug)
		.map((i) => (i.food?.trim() && !i.refSlug ? { quantity: i.quantity, unit: physicalUnit(i.unit), facts: foodFacts(i.food) } : { quantity: null, unit: null, facts: NO_FACTS }));
	return estimate(lines, r.servings);
}
