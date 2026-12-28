import { fail } from '@sveltejs/kit';
import { ensureList, lists } from '$lib/server/shopping';
import { isIsoDate, isRealDay, isoDate } from '$lib/format';
import { findRecipeId, hasRecipes, listRecipeFoods, listTerms } from '$lib/server/recipes';
import { allHouseholds } from '$lib/server/households';
import { isRepeat } from '$lib/repeat';
import { translate } from '$lib/i18n/core';
import {
	addMeal, addMealRule, addRepeatingMeal, addWeekToList, fillWeek, isMeal, mealName, mealRules, moveMeal, planEntries, planRandomMeal, removeMeal, removeMealRule, removeMealSeries, restoreMeals, ruleIsEmpty, splitFoods, weekDays
} from '$lib/server/mealplan';

/** The Monday of the week a date is in (today's week by default), as YYYY-MM-DD. */
function weekStart(param: string | null) {
	const d = isIsoDate(param) ? new Date(param + 'T12:00:00') : new Date();
	d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
	return isoDate(d);
}

export const load = ({ url, locals }) => {
	const hid = locals.user!.householdId;
	const start = weekStart(url.searchParams.get('week'));
	return {
		start, today: isoDate(new Date()), entries: planEntries(hid, start, weekDays(start)[6]), lists: lists(hid),
		rules: mealRules(hid),
		categories: listTerms('category', { visibleTo: hid }), tags: listTerms('tag', { visibleTo: hid }),
		foods: listRecipeFoods(hid).map((f) => f.name),
		households: allHouseholds()
	};
};

export const actions = {
	add: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const date = f.get('date');
		const meal = f.get('meal') ?? 'dinner';
		if (!isRealDay(date) || !isMeal(meal)) return fail(400);
		const recipe = String(f.get('recipe') ?? '');
		const recipeId = recipe ? findRecipeId(recipe, locals.user!.householdId) : null;
		const title = String(f.get('title') ?? '').trim();
		if (!recipeId && !title) return fail(400, { error: t('Pick a recipe or write a note.') });
		const repeat = f.get('repeat');
		const entry = { date, meal, recipeId, title };
		if (isRepeat(repeat)) {
			const until = f.get('until');
			if (!isRealDay(until) || until < date) return fail(400, { error: t('Pick the last day to repeat on.') });
			return { repeated: addRepeatingMeal(locals.user!.householdId, locals.user!.id, entry, repeat, until).count };
		}
		addMeal(locals.user!.householdId, locals.user!.id, entry);
	},
	random: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const date = f.get('date');
		const meal = f.get('meal') ?? 'dinner';
		if (!isIsoDate(date) || !isMeal(meal)) return fail(400);
		if (!planRandomMeal(locals.user!.householdId, locals.user!.id, date, meal))
			return fail(400, { error: hasRecipes(locals.user!.householdId) ? t('No recipe fits the rule for that day.') : t('Add some recipes first.') });
	},
	fill: async ({ request, locals }) => {
		const start = (await request.formData()).get('start');
		if (!isIsoDate(start)) return fail(400);
		return { filled: fillWeek(locals.user!.householdId, locals.user!.id, start) };
	},
	addRule: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const day = f.get('day') === '' || f.get('day') == null ? null : Number(f.get('day'));
		const meal = String(f.get('meal') || '') || null;
		const many = (k: string) => [...new Set(f.getAll(k).flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean))].slice(0, 50);
		const known = new Set(allHouseholds().map((h) => h.id));
		const foodNames = listRecipeFoods(locals.user!.householdId).map((x) => x.name);
		const foods = (k: string) => splitFoods(f.getAll(k).map(String), foodNames);
		const rule = { categories: many('categories'), tags: many('tags'), foods: foods('foods'), excludeFoods: foods('excludeFoods'), households: many('households').filter((h) => known.has(h)) };
		if (ruleIsEmpty(rule)) return fail(400, { ruleError: t('Pick at least one category, tag, food or household.') });
		addMealRule(locals.user!.householdId, { day, meal, ...rule });
	},
	removeRule: async ({ request, locals }) => {
		removeMealRule(locals.user!.householdId, String((await request.formData()).get('id')));
	},
	move: async ({ request, locals }) => {
		const f = await request.formData();
		const date = f.get('date');
		if (!isIsoDate(date)) return fail(400);
		const meal = f.get('meal');
		moveMeal(locals.user!.householdId, String(f.get('id')), date, isMeal(meal) ? meal : null);
	},
	remove: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		const name = mealName(locals.user!.householdId, id);
		if (removeMeal(locals.user!.householdId, id)) return { removed: { ids: [id], name } };
	},
	removeSeries: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		const name = mealName(locals.user!.householdId, id);
		const ids = removeMealSeries(locals.user!.householdId, id);
		if (ids.length) return { removed: { ids, name } };
	},
	restore: async ({ request, locals }) => {
		if (!restoreMeals(locals.user!.householdId, (await request.formData()).getAll('id').map(String))) return fail(404, { gone: true });
	},
	shop: async ({ request, locals }) => {
		const f = await request.formData();
		const listId = ensureList(locals.user!.householdId, String(f.get('list') || ''));
		const { items, recipes } = addWeekToList(locals.user!.householdId, listId, String(f.get('start')), { skipPantry: f.get('skipPantry') === '1' });
		return { shopped: items, listId, recipes };
	}
};
