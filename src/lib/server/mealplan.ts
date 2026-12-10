import { all, get } from './db';
import { foodParams, RECIPE_HAS_FOOD } from './recipes';

/** A household's rule for what shuffle and "Fill the week" may pick. Every list it sets must match. */
export interface MealRule {
	id: string;
	day: number | null;
	meal: string | null;
	categories: string[];
	tags: string[];
	/** Recipes with any of these foods */
	foods: string[];
	/** …and none of these */
	excludeFoods: string[];
	/** Only recipes from these households (who added them) */
	households: string[];
}

type RuleRow = { id: string; day: number | null; meal: string | null; categories: string; tags: string; foods: string; exclude_foods: string; households: string };
const list = (s: string | null | undefined): string[] => {
	try {
		const v = JSON.parse(s || '[]');
		return Array.isArray(v) ? v.map(String) : [];
	} catch {
		return [];
	}
};
const toRule = (r: RuleRow): MealRule => ({
	id: r.id, day: r.day, meal: r.meal, categories: list(r.categories), tags: list(r.tags), foods: list(r.foods), excludeFoods: list(r.exclude_foods), households: list(r.households)
});

export const mealRules = (hid: string) =>
	all<RuleRow>('SELECT * FROM meal_rules WHERE household_id = ? ORDER BY day IS NULL, day, meal', hid).map(toRule);

/** A rule needs something to pick by besides its day and meal. */
export const ruleIsEmpty = (r: Pick<MealRule, 'categories' | 'tags' | 'foods' | 'excludeFoods' | 'households'>) =>
	!r.categories.length && !r.tags.length && !r.foods.length && !r.excludeFoods.length && !r.households.length;

/** Monday is 0. */
export const dayOfWeek = (date: string) => (new Date(date + 'T12:00:00').getDay() + 6) % 7;

/** The most specific rule wins: day + meal, then meal, then day, then a catch-all. */
export function ruleFor(date: string, meal: string, hid: string): MealRule | null {
	const dow = dayOfWeek(date);
	const rules = all<RuleRow>('SELECT * FROM meal_rules WHERE household_id = ? AND (day IS NULL OR day = ?) AND (meal IS NULL OR meal = ?)', hid, dow, meal);
	const score = (r: RuleRow) => (r.day != null ? 2 : 0) + (r.meal ? 1 : 0);
	const best = rules.sort((a, b) => score(b) - score(a))[0];
	return best ? toRule(best) : null;
}

/** The SQL conditions a rule puts on recipes `r`. */
export function ruleWhere(rule: MealRule): { where: string[]; params: unknown[] } {
	const where: string[] = [];
	const params: unknown[] = [];
	for (const [kind, values] of [['category', rule.categories], ['tag', rule.tags]] as const) {
		if (!values.length) continue;
		where.push(`EXISTS (SELECT 1 FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = r.id AND t.kind = ? AND t.slug IN (${values.map(() => '?').join(',')}))`);
		params.push(kind, ...values);
	}
	if (rule.foods.length) {
		where.push('(' + rule.foods.map(() => RECIPE_HAS_FOOD).join(' OR ') + ')');
		for (const f of rule.foods) params.push(...foodParams(f));
	}
	for (const f of rule.excludeFoods) {
		where.push(`NOT ${RECIPE_HAS_FOOD}`);
		params.push(...foodParams(f));
	}
	if (rule.households.length) {
		where.push(`r.household_id IN (${rule.households.map(() => '?').join(',')})`);
		params.push(...rule.households);
	}
	return { where, params };
}

/** A recipe for a slot: one that fits the rule and hasn't been planned or made lately if there is one, else any that fits. */
export function pickRecipe(date: string, meal: string, hid: string): string | null {
	const rule = ruleFor(date, meal, hid);
	let where: string[] = [];
	let params: unknown[] = [];
	if (rule) ({ where, params } = ruleWhere(rule));
	else if (meal !== 'dinner') {
		// No rule: a category named after the meal ("Breakfast", "Dessert") is a good hint when it exists
		where.push(`EXISTS (SELECT 1 FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = r.id AND t.kind = 'category' AND t.slug = ?)`);
		params.push(meal);
	}
	const base = where.length ? where.join(' AND ') : '1';
	const fresh = `r.id NOT IN (SELECT recipe_id FROM meal_plan WHERE household_id = ? AND recipe_id IS NOT NULL AND date > date(?, '-21 days') AND date < date(?, '+7 days'))
		AND r.id NOT IN (SELECT recipe_id FROM journal WHERE kind = 'made' AND at > datetime('now', '-14 days'))`;
	return (
		get<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${base} AND ${fresh} ORDER BY random() LIMIT 1`, ...params, hid, date, date)?.id ??
		get<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${base} ORDER BY random() LIMIT 1`, ...params)?.id ??
		(rule ? null : (get<{ id: string }>('SELECT id FROM recipes ORDER BY random() LIMIT 1')?.id ?? null))
	);
}

/**
 * Food names typed into a rule, separated by commas. A name that itself has a comma ("Beans, baked") stays whole
 * when recipes use it.
 */
export function splitFoods(typed: string[], known: Iterable<string>): string[] {
	const names = new Set([...known].map((k) => k.toLowerCase()));
	const out: string[] = [];
	for (const text of typed) {
		const parts = text.split(',').map((x) => x.trim());
		for (let i = 0; i < parts.length; i++) {
			// The longest run of parts that makes up a known food wins.
			let j = parts.length;
			while (j > i + 1 && !names.has(parts.slice(i, j).join(', ').toLowerCase())) j--;
			const name = parts.slice(i, j).join(', ');
			if (name) out.push(name);
			i = j - 1;
		}
	}
	return [...new Set(out)].slice(0, 50);
}
