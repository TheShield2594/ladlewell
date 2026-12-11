import { all, get, run, tx, uid } from './db';
import { foodParams, RECIPE_HAS_FOOD } from './recipes';
import { addRecipeToList } from './shopping';
import { emit } from './webhooks';
import { isIsoDate, isoDate } from '$lib/format';
import { MEALS, type Meal } from '$lib/types';

/* ---------- the plan ---------- */

export const isMeal = (m: unknown): m is Meal => (MEALS as readonly unknown[]).includes(m);

/** A planned meal: a recipe (with its scale) or a free-text title such as "Leftovers". */
export interface PlannedMeal {
	id: string;
	date: string;
	meal: Meal;
	title: string;
	note: string;
	scale: number;
	recipe_id: string | null;
	slug: string | null;
	name: string | null;
	image: string | null;
	/** The recipe's total time, if it has one */
	minutes: number | null;
}

/** Meals in the order of a day. */
const MEAL_ORDER = `CASE m.meal ${MEALS.map((m, i) => `WHEN '${m}' THEN ${i}`).join(' ')} ELSE ${MEALS.length} END`;

/** The household's plan from `start` to `end` (both YYYY-MM-DD, inclusive), day by day in the order planned. */
export const planEntries = (householdId: string, start: string, end: string) =>
	all<PlannedMeal>(
		`SELECT m.id, m.date, m.meal, m.title, m.note, m.scale, r.id AS recipe_id, r.slug, r.name, r.image, coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes) AS minutes
		 FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id WHERE m.household_id = ? AND m.date BETWEEN ? AND ? ORDER BY m.date, ${MEAL_ORDER}, m.rowid`,
		householdId, start, end
	);

export interface NewMeal {
	date: string;
	meal: Meal;
	recipeId?: string | null;
	/** Shown when there's no recipe */
	title?: string;
	note?: string;
	scale?: number;
}

function insertMeal(householdId: string, userId: string, m: NewMeal): string {
	const id = uid();
	run('INSERT INTO meal_plan (id, date, meal, recipe_id, title, note, scale, created_by, household_id) VALUES (?,?,?,?,?,?,?,?,?)',
		id, m.date, m.meal, m.recipeId ?? null, m.recipeId ? '' : (m.title ?? '').trim(), m.note ?? '', m.scale && m.scale > 0 ? m.scale : 1, userId, householdId);
	return id;
}

/** Plan a meal and tell the household's webhooks. The caller has checked the date, meal and recipe. */
export function addMeal(householdId: string, userId: string, m: NewMeal): string {
	const id = insertMeal(householdId, userId, m);
	const slug = m.recipeId ? get<{ slug: string }>('SELECT slug FROM recipes WHERE id = ?', m.recipeId)?.slug : undefined;
	emit('mealplan.created', { date: m.date, meal: m.meal, ...(slug ? { recipe: slug } : {}) }, householdId);
	return id;
}

/** Plan a recipe the household's rules allow for this slot. Null when none fits. */
export function planRandomMeal(householdId: string, userId: string, date: string, meal: Meal): string | null {
	const recipeId = pickRecipe(date, meal, householdId);
	return recipeId ? addMeal(householdId, userId, { date, meal, recipeId }) : null;
}

/** "Plan my week": a dinner for every day from `start` that doesn't have one yet. Returns how many were planned. */
export function fillWeek(householdId: string, userId: string, start: string): number {
	let n = 0;
	tx(() => {
		for (const date of weekDays(start)) {
			if (get("SELECT 1 FROM meal_plan WHERE household_id = ? AND date = ? AND meal = 'dinner'", householdId, date)) continue;
			const recipeId = pickRecipe(date, 'dinner', householdId);
			if (!recipeId) continue;
			insertMeal(householdId, userId, { date, meal: 'dinner', recipeId });
			n++;
		}
	});
	if (n) emit('mealplan.created', { week: start, filled: n }, householdId);
	return n;
}

/** Move a planned meal to another day (and meal, when given). False when it isn't the household's. */
export const moveMeal = (householdId: string, id: string, date: string, meal?: Meal | null) =>
	run('UPDATE meal_plan SET date = ?, meal = coalesce(?, meal) WHERE id = ? AND household_id = ?', date, meal ?? null, id, householdId).changes > 0;

/** False when there was no such meal in the household's plan. */
export const removeMeal = (householdId: string, id: string) => run('DELETE FROM meal_plan WHERE id = ? AND household_id = ?', id, householdId).changes > 0;

/** The seven days from `start`, as YYYY-MM-DD. */
export function weekDays(start: string): string[] {
	return Array.from({ length: 7 }, (_, i) => {
		const d = new Date(start + 'T12:00:00');
		d.setDate(d.getDate() + i);
		return isoDate(d);
	});
}

/** Put the recipes planned for the week from `start` on a list, each at its planned scale. */
export function addWeekToList(householdId: string, listId: string, start: string, opts: { skipPantry?: boolean } = {}) {
	if (!isIsoDate(start)) return { items: 0, recipes: 0 };
	const rows = all<{ recipe_id: string; scale: number }>(
		'SELECT recipe_id, scale FROM meal_plan WHERE household_id = ? AND recipe_id IS NOT NULL AND date BETWEEN ? AND ?',
		householdId, start, weekDays(start)[6]
	);
	let items = 0;
	for (const r of rows) items += addRecipeToList(listId, r.recipe_id, r.scale, opts);
	return { items, recipes: rows.length };
}

/* ---------- rules ---------- */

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

/** Save a rule for the household. Day 0 is Monday; null day or meal means any. */
export function addMealRule(householdId: string, rule: Omit<MealRule, 'id'>): string {
	const id = uid();
	run(
		'INSERT INTO meal_rules (id, household_id, day, meal, categories, tags, foods, exclude_foods, households) VALUES (?,?,?,?,?,?,?,?,?)',
		id, householdId, rule.day != null && rule.day >= 0 && rule.day <= 6 ? rule.day : null, rule.meal,
		JSON.stringify(rule.categories), JSON.stringify(rule.tags), JSON.stringify(rule.foods), JSON.stringify(rule.excludeFoods), JSON.stringify(rule.households)
	);
	return id;
}

export const removeMealRule = (householdId: string, id: string) => run('DELETE FROM meal_rules WHERE id = ? AND household_id = ?', id, householdId).changes > 0;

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
