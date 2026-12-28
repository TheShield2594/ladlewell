/**
 * Estimated cost and nutrition of a recipe, worked out from its ingredient lines and what the food
 * records know: a price, nutrition per 100 g, what one piece weighs and how heavy a millilitre is.
 * Lines whose amount can't be turned into the food's price unit or into grams are left out, and the
 * estimate says how many lines it covers.
 */
import { convertTo } from './format';

/** Per 100 g: calories in kcal, sodium in mg, the rest in g. */
export const NUTRIENTS = ['calories', 'protein', 'fat', 'saturatedFat', 'carbohydrate', 'sugar', 'fiber', 'sodium'] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export type NutrientValues = Partial<Record<Nutrient, number>>;
export const nutrientUnit = (k: Nutrient) => (k === 'calories' ? 'kcal' : k === 'sodium' ? 'mg' : 'g');

export interface FoodPrice {
	amount: number;
	/** How much the price buys: 1.99 for 500 g → amount 1.99, quantity 500, unit "g". No unit: per piece. */
	quantity: number;
	unit: string | null;
}

export interface FoodFacts {
	price: FoodPrice | null;
	per100g: NutrientValues | null;
	/** What one piece weighs, for amounts without a unit ("2 eggs") */
	gramsEach: number | null;
	/** Density, for volumes; water (1) when not set */
	gramsPerMl: number | null;
}

export const NO_FACTS: FoodFacts = { price: null, per100g: null, gramsEach: null, gramsPerMl: null };

const isMass = (u: string) => convertTo(1, u, 'g') != null;
const isVolume = (u: string) => convertTo(1, u, 'ml') != null;

/** What an amount of a food weighs, or null when that can't be told. */
export function gramsOf(qty: number, unit: string | null | undefined, f: Pick<FoodFacts, 'gramsEach' | 'gramsPerMl'>): number | null {
	const u = unit?.trim();
	if (!u) return f.gramsEach ? qty * f.gramsEach : null;
	if (isMass(u)) return convertTo(qty, u, 'g');
	if (isVolume(u)) return convertTo(qty, u, 'ml')! * (f.gramsPerMl || 1);
	return null;
}

/** What a line costs, or null when it can't be priced. */
export function lineCost(qty: number, unit: string | null | undefined, f: FoodFacts): number | null {
	const p = f.price;
	if (!p || !(p.quantity > 0)) return null;
	const u = unit?.trim() || null;
	const pu = p.unit?.trim() || null;
	// Same unit, or both weights or both volumes: no grams needed.
	const direct = !u && !pu ? qty : u && pu ? convertTo(qty, u, pu) : null;
	if (direct != null) return (direct / p.quantity) * p.amount;
	const g = gramsOf(qty, u, f);
	const pg = gramsOf(p.quantity, pu, f);
	return g != null && pg ? (g / pg) * p.amount : null;
}

/** A line's nutrition, or null when its weight or the food's nutrition isn't known. */
export function lineNutrition(qty: number, unit: string | null | undefined, f: FoodFacts): NutrientValues | null {
	if (!f.per100g || !Object.keys(f.per100g).length) return null;
	const g = gramsOf(qty, unit, f);
	if (g == null) return null;
	const out: NutrientValues = {};
	for (const k of NUTRIENTS) if (f.per100g[k] != null) out[k] = (f.per100g[k]! * g) / 100;
	return out;
}

export interface EstimateLine {
	quantity: number | null | undefined;
	unit: string | null | undefined;
	facts: FoodFacts;
}

export interface Estimate {
	/** Lines that name a food: what "covered" is out of */
	lines: number;
	cost: { total: number; perServing: number | null; covered: number } | null;
	nutrition: { values: NutrientValues; perServing: boolean; covered: number } | null;
}

/** Add up the lines. Per serving when the recipe says how many it serves, otherwise for the whole recipe. */
export function estimate(lines: EstimateLine[], servings: number | null | undefined): Estimate {
	const per = servings && servings > 0 ? servings : null;
	let total = 0;
	let priced = 0;
	let counted = 0;
	const sums: NutrientValues = {};
	for (const l of lines) {
		if (l.quantity == null || !(l.quantity > 0)) continue;
		const c = lineCost(l.quantity, l.unit, l.facts);
		if (c != null) {
			total += c;
			priced++;
		}
		const n = lineNutrition(l.quantity, l.unit, l.facts);
		if (n) {
			counted++;
			for (const k of NUTRIENTS) if (n[k] != null) sums[k] = (sums[k] ?? 0) + n[k]!;
		}
	}
	const values: NutrientValues = {};
	for (const k of NUTRIENTS) if (sums[k] != null) values[k] = sums[k]! / (per ?? 1);
	return {
		lines: lines.length,
		cost: priced ? { total, perServing: per ? total / per : null, covered: priced } : null,
		nutrition: counted ? { values, perServing: !!per, covered: counted } : null
	};
}

/** A nutrient amount for display: whole numbers, one decimal under 10 g. */
export function formatNutrient(k: Nutrient, v: number): string {
	const n = k === 'calories' || k === 'sodium' || v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
	return `${n} ${nutrientUnit(k)}`;
}

/** A money amount in the site's currency, falling back to a plain number for an unknown code. */
export function formatMoney(v: number, currency: string, locale?: string): string {
	try {
		return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(v);
	} catch {
		return `${v.toFixed(2)} ${currency}`;
	}
}

/** Read a number from a form or a stored value: positive and finite, or null. */
export function positive(v: unknown): number | null {
	const s = String(v ?? '').trim().replace(',', '.');
	if (!s) return null;
	const n = Number(s);
	return Number.isFinite(n) && n >= 0 ? n : null;
}

/** "350 kcal", "1.2 g", "1 464 kJ" as a number in the nutrient's own unit, or null. */
export function nutrientValue(k: Nutrient, v: unknown): number | null {
	const m = String(v ?? '').replace(/(\d)[\s\u00a0](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/(\d+(?:[.,]\d+)?|[.,]\d+)\s*(kcal|kj|cal|mg|mcg|µg|g)?/i);
	if (!m) return null;
	const n = parseFloat(m[1].replace(',', '.'));
	const unit = m[2]?.toLowerCase();
	if (k === 'calories') return unit === 'kj' ? n / 4.184 : n;
	const mg = unit === 'mg' ? n : unit === 'mcg' || unit === 'µg' ? n / 1000 : unit === 'g' ? n * 1000 : null;
	return mg == null ? n : k === 'sodium' ? mg : mg / 1000;
}

/** An estimate that knows fewer of the ingredients than this says too little to filter by. */
export const ENOUGH = 0.8;

/**
 * A recipe's nutrition per serving as numbers, for the library's filter: what the recipe says, otherwise the
 * estimate when it covers nearly every ingredient. Null when neither tells.
 */
export function nutrientsPerServing(given: Record<string, unknown> | null | undefined, estimated: () => Estimate): NutrientValues | null {
	const out: NutrientValues = {};
	for (const k of NUTRIENTS) {
		const n = nutrientValue(k, given?.[k]);
		if (n != null) out[k] = n;
	}
	if (Object.keys(out).length) return out;
	const e = estimated();
	return e.nutrition?.perServing && e.nutrition.covered >= e.lines * ENOUGH ? e.nutrition.values : null;
}

/** Limits on nutrition per serving, as the library filters by them. */
export type NutrientLimits = Partial<Record<Nutrient, { min?: number; max?: number }>>;
/** A limit's name in an address: maxCalories, minProtein. */
export const limitParam = (side: 'min' | 'max', k: Nutrient) => `${side}${k[0].toUpperCase()}${k.slice(1)}`;

export function limitsFromParams(p: URLSearchParams): NutrientLimits {
	const out: NutrientLimits = {};
	for (const k of NUTRIENTS)
		for (const side of ['min', 'max'] as const) {
			const n = positive(p.get(limitParam(side, k)));
			if (n != null) out[k] = { ...out[k], [side]: n };
		}
	return out;
}
