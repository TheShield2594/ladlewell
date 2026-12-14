/**
 * Nutrition for a food from USDA FoodData Central (https://fdc.nal.usda.gov), for the food editor.
 * The search is by name; generic foods (Foundation, SR Legacy) come first. It works with the public
 * DEMO_KEY, which is heavily rate-limited: set USDA_API_KEY (a free key from api.data.gov) for regular use.
 */
import { env } from '$env/dynamic/private';
import { download } from './outbound';
import type { NutrientValues } from '$lib/costing';

export interface NutritionMatch {
	/** USDA's name for what it found, e.g. "Butter, salted" */
	description: string;
	per100g: NutrientValues;
	/** What one piece weighs, when USDA lists a "1 medium" (or similar) portion */
	gramsEach: number | null;
}

/** USDA nutrient numbers. Energy may come as kcal (208) or, in Foundation foods, from Atwater factors (957, 958). */
const NUMBERS: [keyof NutrientValues, string[]][] = [
	['calories', ['208', '958', '957']],
	['protein', ['203']],
	['fat', ['204']],
	['saturatedFat', ['606']],
	['carbohydrate', ['205']],
	['sugar', ['269', '269.3', '2000']],
	['fiber', ['291']],
	['sodium', ['307']]
];

type UsdaFood = {
	description?: string;
	foodNutrients?: { nutrientNumber?: string; unitName?: string; value?: number }[];
	foodMeasures?: { disseminationText?: string; gramWeight?: number }[];
};

/** Read one search result: values are per 100 g. */
export function fromUsda(food: UsdaFood): NutritionMatch | null {
	const per100g: NutrientValues = {};
	const byNumber = new Map((food.foodNutrients ?? []).filter((n) => typeof n.value === 'number').map((n) => [String(n.nutrientNumber), n]));
	for (const [k, numbers] of NUMBERS) {
		for (const num of numbers) {
			const n = byNumber.get(num);
			if (!n) continue;
			// Energy in kJ would be 1008/268; only kcal is read.
			if (k === 'calories' && n.unitName && !/kcal/i.test(n.unitName)) continue;
			per100g[k] = Math.round(n.value! * 10) / 10;
			break;
		}
	}
	if (!Object.keys(per100g).length) return null;
	const piece = (food.foodMeasures ?? []).find((m) => /^1\s+(medium|large|small|whole|piece|item|egg|clove|fruit)\b/i.test(m.disseminationText ?? '') && (m.gramWeight ?? 0) > 0);
	return { description: food.description ?? '', per100g, gramsEach: piece ? Math.round(piece.gramWeight! * 10) / 10 : null };
}

export class LookupError extends Error {}

export async function lookupNutrition(name: string): Promise<NutritionMatch | null> {
	const key = env.USDA_API_KEY || 'DEMO_KEY';
	const q = new URLSearchParams({ api_key: key, query: name, dataType: 'Foundation,SR Legacy', pageSize: '5' });
	const res = await download(`https://api.nal.usda.gov/fdc/v1/foods/search?${q}`, { timeoutMs: 15_000, maxBytes: 2 * 1024 * 1024, headers: { accept: 'application/json' } });
	if (res.status === 429 || /OVER_RATE_LIMIT/.test(res.body.toString('utf8', 0, 300))) throw new LookupError('rate');
	if (!res.ok) throw new LookupError(`status ${res.status}`);
	const foods = (JSON.parse(res.body.toString('utf8')) as { foods?: UsdaFood[] }).foods ?? [];
	for (const f of foods) {
		const m = fromUsda(f);
		if (m) return m;
	}
	return null;
}
