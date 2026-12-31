import { all, get, run, tx, uid } from './db';
import { jsonList } from './json';
import { recipeWhere, type RecipeFilter, VISIBLE_TO } from './recipe-filter';
import { addRecipesToList, type ListOptions } from './shopping';
import { keepRemoved, putBack } from './undo';
import { emit } from './webhooks';
import { isIsoDate, isRealDay, isoDate } from '$lib/format';
import { cleanScale } from '$lib/scaling';
import { isRepeat, repeatDates, type Repeat } from '$lib/repeat';
import { MEALS, type Meal } from '$lib/types';

/* ---------- the plan ---------- */

export const isMeal = (m: unknown): m is Meal => (MEALS as readonly unknown[]).includes(m);

/** When a meal is planned: its day and meal, and how it repeats, if it does. */
export interface MealSlot { date: string; meal: Meal; repeat: { every: Repeat; until: string } | null }

/** The slot in a form or an API call (dinner, once, unless it says otherwise), or which part of it isn't right. */
export function readSlot(v: { date: unknown; meal: unknown; repeat: unknown; until: unknown }): MealSlot | { wrong: 'date' | 'meal' | 'repeat' | 'until' } {
	const { date, repeat, until } = v;
	const meal = v.meal ?? 'dinner';
	if (!isRealDay(date)) return { wrong: 'date' };
	if (!isMeal(meal)) return { wrong: 'meal' };
	if (repeat == null) return { date, meal, repeat: null };
	if (!isRepeat(repeat)) return { wrong: 'repeat' };
	if (!isRealDay(until) || until < date) return { wrong: 'until' };
	return { date, meal, repeat: { every: repeat, until } };
}

/** The slot a plan form asks for; "Just once" sends an empty repeat. */
export const slotFromForm = (f: FormData) => readSlot({ date: f.get('date'), meal: f.get('meal'), repeat: f.get('repeat') || null, until: f.get('until') });

/** Plan a meal in a slot, as often as it repeats. */
export const planMeal = (householdId: string, userId: string, { date, meal, repeat }: MealSlot, m: Omit<NewMeal, 'date' | 'meal'>) =>
	repeat ? addRepeatingMeal(householdId, userId, { ...m, date, meal }, repeat.every, repeat.until) : { id: addMeal(householdId, userId, { ...m, date, meal }), count: 1 };

/** A planned meal: a recipe (with its scale) or a free-text title such as "Leftovers". */
export interface PlannedMeal {
	id: string;
	date: string;
	meal: Meal;
	title: string;
	note: string;
	scale: number;
	/** Meals planned together to repeat share this */
	series_id: string | null;
	recipe_id: string | null;
	slug: string | null;
	name: string | null;
	image: string | null;
	/** How many the recipe serves as written, if it says */
	servings: number | null;
	/** The recipe's total time, if it has one */
	minutes: number | null;
}

/** Meals in the order of a day. */
const MEAL_ORDER = `CASE m.meal ${MEALS.map((m, i) => `WHEN '${m}' THEN ${i}`).join(' ')} ELSE ${MEALS.length} END`;

const PLANNED = `SELECT m.id, m.date, m.meal, m.title, m.note, m.scale, m.series_id, r.id AS recipe_id, r.slug, r.name, r.image, r.servings, coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes) AS minutes
	FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id AND ${VISIBLE_TO('m.household_id')} WHERE m.household_id = ?`;

/** One planned meal, or null when it isn't the household's. */
export const plannedMeal = (householdId: string, id: string) => get<PlannedMeal>(`${PLANNED} AND m.id = ?`, householdId, id) ?? null;

/** A planned meal as the API answers it. */
export const mealJson = (m: PlannedMeal) => ({ id: m.id, date: m.date, meal: m.meal, title: m.title, note: m.note, scale: m.scale, series: m.series_id, recipe: m.slug, recipeName: m.name });

/** The household's plan from `start` to `end` (both YYYY-MM-DD, inclusive), day by day in the order planned. */
export const planEntries = (householdId: string, start: string, end: string) =>
	all<PlannedMeal>(
		`${PLANNED} AND m.date BETWEEN ? AND ? AND (m.recipe_id IS NULL OR (r.id IS NOT NULL AND r.deleted_at IS NULL)) ORDER BY m.date, ${MEAL_ORDER}, m.rowid`,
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

function insertMeal(householdId: string, userId: string, m: NewMeal, series: string | null = null): string {
	const id = uid();
	run('INSERT INTO meal_plan (id, date, meal, recipe_id, title, note, scale, created_by, household_id, series_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
		id, m.date, m.meal, m.recipeId ?? null, m.recipeId ? '' : (m.title ?? '').trim(), m.note ?? '', m.scale && m.scale > 0 ? m.scale : 1, userId, householdId, series);
	return id;
}

/** Plan a meal and tell the household's webhooks. The caller has checked the date, meal and recipe. */
export function addMeal(householdId: string, userId: string, m: NewMeal): string {
	const id = insertMeal(householdId, userId, m);
	const slug = m.recipeId ? get<{ slug: string }>('SELECT slug FROM recipes WHERE id = ?', m.recipeId)?.slug : undefined;
	emit('mealplan.created', { date: m.date, meal: m.meal, ...(slug ? { recipe: slug } : {}) }, householdId);
	return id;
}

/** Plan a meal again and again until a last day (a year at most). Each is a meal of its own: moving or removing one leaves the rest. */
export function addRepeatingMeal(householdId: string, userId: string, m: NewMeal, repeat: Repeat, until: string): { id: string; count: number } {
	const dates = repeatDates(m.date, repeat, until);
	if (dates.length === 1) return { id: addMeal(householdId, userId, m), count: 1 };
	const series = uid();
	const ids = tx(() => dates.map((date) => insertMeal(householdId, userId, { ...m, date }, series)));
	const slug = m.recipeId ? get<{ slug: string }>('SELECT slug FROM recipes WHERE id = ?', m.recipeId)?.slug : undefined;
	emit('mealplan.created', { date: m.date, meal: m.meal, ...(slug ? { recipe: slug } : {}), repeat, times: dates.length }, householdId);
	return { id: ids[0], count: dates.length };
}

/** Remove a repeated meal and those planned with it on later days. Returns the ids of those that went. */
export function removeMealSeries(householdId: string, id: string): string[] {
	const m = get<{ date: string; series_id: string | null }>('SELECT date, series_id FROM meal_plan WHERE id = ? AND household_id = ?', id, householdId);
	if (!m) return [];
	const ids = m.series_id ? all<{ id: string }>('SELECT id FROM meal_plan WHERE household_id = ? AND series_id = ? AND (date >= ? OR id = ?)', householdId, m.series_id, m.date, id).map((r) => r.id) : [id];
	return tx(() => ids.filter((x) => removeMeal(householdId, x)));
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
			// A dinner whose recipe is in the trash doesn't show on the plan, so its day is empty.
			if (planEntries(householdId, date, date).some((m) => m.meal === 'dinner')) continue;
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

/** What can be changed about a planned meal. The title only shows on one without a recipe. */
export type MealPatch = Partial<Pick<NewMeal, 'date' | 'meal' | 'scale' | 'note' | 'title'>>;

/** Change a planned meal; what's left out stays. False when it isn't the household's. */
export function updateMeal(householdId: string, id: string, p: MealPatch): boolean {
	return run(
		`UPDATE meal_plan SET date = coalesce(?, date), meal = coalesce(?, meal), scale = coalesce(?, scale), note = coalesce(?, note),
		 title = CASE WHEN recipe_id IS NULL THEN coalesce(?, title) ELSE title END WHERE id = ? AND household_id = ?`,
		p.date ?? null, p.meal ?? null, p.scale == null ? null : cleanScale(p.scale), p.note?.trim().slice(0, 1000) ?? null, p.title?.trim() || null, id, householdId
	).changes > 0;
}

/**
 * Plan the meals of one week again in another, each on the same day of it. What that day has already (the same meal
 * with the same recipe or title) isn't planned twice. Returns how many were planned.
 */
export function copyWeek(householdId: string, userId: string, from: string, to: string): number {
	const [source, target] = [weekDays(from), weekDays(to)];
	const what = (m: PlannedMeal) => JSON.stringify([m.date, m.meal, m.recipe_id ?? m.title]);
	const there = new Set(planEntries(householdId, target[0], target[6]).map(what));
	const missing = planEntries(householdId, source[0], source[6])
		.map((m) => ({ ...m, date: target[source.indexOf(m.date)] }))
		.filter((m) => !there.has(what(m)));
	tx(() => missing.forEach((m) => insertMeal(householdId, userId, { date: m.date, meal: m.meal, recipeId: m.recipe_id, title: m.title, note: m.note, scale: m.scale })));
	if (missing.length) emit('mealplan.created', { week: to, copied: missing.length }, householdId);
	return missing.length;
}

/** What the plan calls a meal: its recipe's name or its own title. */
export const mealName = (householdId: string, id: string) =>
	get<{ name: string }>(`SELECT coalesce(r.name, m.title) AS name FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id AND ${VISIBLE_TO('m.household_id')} WHERE m.id = ? AND m.household_id = ?`, id, householdId)?.name ?? '';

/** Take a meal off the plan; it can be put back for a day. False when there was no such meal in the household's plan. */
export function removeMeal(householdId: string, id: string): boolean {
	if (!get('SELECT 1 FROM meal_plan WHERE id = ? AND household_id = ?', id, householdId)) return false;
	return tx(() => {
		keepRemoved('meal_plan', householdId, id);
		return run('DELETE FROM meal_plan WHERE id = ?', id).changes > 0;
	});
}

/** Undo removeMeal and removeMealSeries. Returns how many meals came back. */
export const restoreMeals = (householdId: string, ids: string[]) => tx(() => ids.filter((id) => putBack('meal_plan', householdId, id)).length);

/** The first day of the week a date is in, where weeks start on `first` (0 is Sunday). */
export function weekStart(date: string, first: number): string {
	const d = new Date(date + 'T12:00:00');
	d.setDate(d.getDate() - ((d.getDay() - first + 7) % 7));
	return isoDate(d);
}

/** The seven days from `start`, as YYYY-MM-DD. */
export function weekDays(start: string): string[] {
	return Array.from({ length: 7 }, (_, i) => {
		const d = new Date(start + 'T12:00:00');
		d.setDate(d.getDate() + i);
		return isoDate(d);
	});
}

/** Put the recipes planned for the week from `start` on a list, each at its planned scale. */
export function addWeekToList(householdId: string, listId: string, start: string, opts: ListOptions = {}) {
	if (!isIsoDate(start)) return { items: 0, recipes: 0 };
	const planned = all<{ id: string; scale: number }>(
		'SELECT recipe_id AS id, scale FROM meal_plan WHERE household_id = ? AND recipe_id IS NOT NULL AND date BETWEEN ? AND ? ORDER BY date',
		householdId, start, weekDays(start)[6]
	);
	return addRecipesToList(listId, planned, opts);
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
const toRule = (r: RuleRow): MealRule => ({
	id: r.id, day: r.day, meal: r.meal, categories: jsonList(r.categories), tags: jsonList(r.tags), foods: jsonList(r.foods), excludeFoods: jsonList(r.exclude_foods), households: jsonList(r.households)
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

/** The recipes a rule allows: any of its categories, tags and foods, none of its excluded foods, from its households. */
export const ruleFilter = (rule: MealRule): RecipeFilter => ({
	categories: rule.categories, tags: rule.tags, foods: rule.foods, excludeFoods: rule.excludeFoods, households: rule.households
});

/** A recipe for a slot: one that fits the rule and hasn't been planned or made lately if there is one, else any that fits. */
export function pickRecipe(date: string, meal: string, hid: string): string | null {
	const rule = ruleFor(date, meal, hid);
	// No rule: a category named after the meal ("Breakfast", "Dessert") is a good hint when it exists.
	const visible = recipeWhere({ visibleTo: hid });
	const { sql, params } = recipeWhere({ visibleTo: hid }, rule ? ruleFilter(rule) : meal !== 'dinner' ? { categories: [meal] } : null);
	const fresh = `r.id NOT IN (SELECT recipe_id FROM meal_plan WHERE household_id = ? AND recipe_id IS NOT NULL AND date > date(?, '-21 days') AND date < date(?, '+7 days'))
		AND r.id NOT IN (SELECT recipe_id FROM journal WHERE kind = 'made' AND at > datetime('now', '-14 days'))`;
	return (
		get<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${sql} AND ${fresh} ORDER BY random() LIMIT 1`, ...params, hid, date, date)?.id ??
		get<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${sql} ORDER BY random() LIMIT 1`, ...params)?.id ??
		(rule ? null : (get<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${visible.sql} ORDER BY random() LIMIT 1`, ...visible.params)?.id ?? null))
	);
}

/**
 * Food names typed into a rule, separated by commas. A name that itself has a comma ("Beans, baked") stays whole
 * when recipes use it.
 */
export function splitFoods(typed: string[], known: Iterable<string>): string[] {
	const names = new Set([...known].map((k) => k.toLowerCase()));
	const out: string[] = [];
	for (const text of typed.slice(0, 50)) {
		const parts = text.slice(0, 5000).split(',', 200).map((x) => x.trim());
		for (let i = 0; i < parts.length; i++) {
			// The longest run of parts that makes up a known food wins. No food's name has more than a few commas.
			let j = Math.min(parts.length, i + 6);
			while (j > i + 1 && !names.has(parts.slice(i, j).join(', ').toLowerCase())) j--;
			const name = parts.slice(i, j).join(', ');
			if (name) out.push(name);
			i = j - 1;
		}
	}
	return [...new Set(out)].slice(0, 50);
}
