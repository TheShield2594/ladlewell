import { fail } from '@sveltejs/kit';
import { ensureList, lists } from '$lib/server/shopping';
import { isIsoDate, isoDate } from '$lib/format';
import { findRecipeId, hasRecipes, listRecipeFoods, listTerms } from '$lib/server/recipes';
import { allHouseholds, householdPreferences, libraryVisible } from '$lib/server/households';
import { currency } from '$lib/server/costing';
import { planFigures } from '$lib/server/week-figures';
import { subRecipesOf } from '$lib/server/sub-recipes';
import { translate } from '$lib/i18n/core';
import {
	addMealRule, addWeekToList, copyWeek, fillWeek, isMeal, mealName, mealRules, moveMeal, planEntries, planMeal, planRandomMeal, removeMeal, removeMealRule, removeMealSeries, restoreMeals, ruleIsEmpty, slotFromForm, splitFoods, updateMeal, weekDays, weekStart
} from '$lib/server/mealplan';

export const load = ({ url, locals }) => {
	const hid = locals.user!.householdId;
	const today = isoDate(new Date());
	const week = url.searchParams.get('week');
	const firstDay = householdPreferences(hid).weekStart;
	const start = weekStart(isIsoDate(week) ? week : today, firstDay);
	const entries = planEntries(hid, start, weekDays(start)[6]);
	return {
		start, today, firstDay, entries, lists: lists(hid),
		figures: planFigures(entries), currency: currency(),
		subRecipes: subRecipesOf(entries.flatMap((e) => (e.recipe_id ? [{ id: e.recipe_id, scale: e.scale }] : [])), hid),
		rules: mealRules(hid),
		categories: listTerms('category', { visibleTo: hid }), tags: listTerms('tag', { visibleTo: hid }),
		foods: listRecipeFoods(hid).map((f) => f.name),
		households: allHouseholds().filter((h) => libraryVisible(h.id, hid))
	};
};

export const actions = {
	add: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const slot = slotFromForm(f);
		if ('wrong' in slot) return slot.wrong === 'until' ? fail(400, { error: t('Pick the last day to repeat on.') }) : fail(400);
		const recipe = String(f.get('recipe') ?? '');
		const recipeId = recipe ? findRecipeId(recipe, locals.user!.householdId) : null;
		const title = String(f.get('title') ?? '').trim();
		if (!recipeId && !title) return fail(400, { error: t('Pick a recipe or write a note.') });
		const { count } = planMeal(locals.user!.householdId, locals.user!.id, slot, { recipeId, title });
		if (slot.repeat) return { repeated: count };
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
	copy: async ({ request, locals }) => {
		const start = (await request.formData()).get('start');
		if (!isIsoDate(start)) return fail(400);
		const before = new Date(start + 'T12:00:00');
		before.setDate(before.getDate() - 7);
		return { copied: copyWeek(locals.user!.householdId, locals.user!.id, isoDate(before), start) };
	},
	edit: async ({ request, locals }) => {
		const f = await request.formData();
		const meal = f.get('meal');
		const text = (k: string) => (f.has(k) ? String(f.get(k)) : undefined);
		const n = Number(String(f.get('amount') ?? '').replace(',', '.'));
		// The form asks for servings where the recipe says how many it makes, otherwise for how many times as much.
		// Untouched, the scale stays exactly what it was: the box shows it rounded.
		const per = Number(f.get('per')) || 1;
		updateMeal(locals.user!.householdId, String(f.get('id')), { meal: isMeal(meal) ? meal : undefined, scale: n > 0 && f.get('amount') !== f.get('amountWas') ? n / per : undefined, note: text('note'), title: text('title') });
	},
	addRule: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const day = f.get('day') === '' || f.get('day') == null ? null : Number(f.get('day'));
		const meal = String(f.get('meal') || '') || null;
		const many = (k: string) => [...new Set(f.getAll(k).flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean))].slice(0, 50);
		const known = new Set(allHouseholds().filter((h) => libraryVisible(h.id, locals.user!.householdId)).map((h) => h.id));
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
		const { items, recipes } = addWeekToList(locals.user!.householdId, listId, String(f.get('start')), { skipPantry: f.get('skipPantry') === '1', readyMade: f.getAll('readyMade').map(String) });
		return { shopped: items, listId, recipes };
	}
};
