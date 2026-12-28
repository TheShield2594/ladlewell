import { get } from './db';
import { recipeEstimate } from './costing';
import { ensureProfiles } from './diet';
import { ENOUGH, NUTRIENTS, type NutrientValues } from '$lib/costing';
import type { PlannedMeal } from './mealplan';

/** What a stretch of the plan costs to cook, and what a day of it feeds someone who eats a serving of each meal. */
export interface PlanFigures {
	/** Planned meals that are recipes: what the counts below are out of. */
	meals: number;
	cost: { total: number; meals: number } | null;
	nutrition: { perDay: NutrientValues; meals: number } | null;
}

/** Add up planned meals. A recipe whose foods tell too little of its cost or nutrition isn't guessed at: it's left out of the count. */
export function planFigures(entries: PlannedMeal[]): PlanFigures {
	ensureProfiles();
	const planned = entries.filter((e) => e.recipe_id);
	const known = new Map<string, { cost: number | null; nutrients: NutrientValues | null }>();
	const figures = (id: string) => {
		let f = known.get(id);
		if (!f) {
			const r = get<{ servings: number | null; householdId: string | null; nutrients: string | null; settings: string }>('SELECT servings, household_id AS householdId, nutrients, settings FROM recipes WHERE id = ?', id)!;
			const { lines, cost } = recipeEstimate({ id, ...r });
			known.set(id, (f = {
				cost: cost && cost.covered >= lines * ENOUGH ? cost.total : null,
				nutrients: r.nutrients && !JSON.parse(r.settings || '{}').hideNutrition ? JSON.parse(r.nutrients) : null
			}));
		}
		return f;
	};
	let total = 0;
	let priced = 0;
	let counted = 0;
	const sums: NutrientValues = {};
	const days = new Set<string>();
	for (const e of planned) {
		const { cost, nutrients } = figures(e.recipe_id!);
		if (cost != null) {
			total += cost * e.scale;
			priced++;
		}
		// Making twice as much feeds more people, not one person twice.
		if (nutrients) {
			counted++;
			days.add(e.date);
			for (const k of NUTRIENTS) if (nutrients[k] != null) sums[k] = (sums[k] ?? 0) + nutrients[k];
		}
	}
	const perDay: NutrientValues = {};
	for (const k of NUTRIENTS) if (sums[k] != null) perDay[k] = sums[k] / days.size;
	return { meals: planned.length, cost: priced ? { total, meals: priced } : null, nutrition: counted ? { perDay, meals: counted } : null };
}
