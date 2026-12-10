import { fail } from '@sveltejs/kit';
import { all, get, run, uid } from '$lib/server/db';
import { addRecipeToList, ensureList, lists } from '$lib/server/shopping';
import { isoDate } from '$lib/format';
import { MEALS } from '$lib/types';
import { listRecipeFoods, listTerms } from '$lib/server/recipes';
import { emit } from '$lib/server/webhooks';
import { translate } from '$lib/i18n/core';
import { mealRules, pickRecipe, ruleIsEmpty, splitFoods } from '$lib/server/mealplan';

function weekStart(param: string | null) {
	const d = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? new Date(param + 'T12:00:00') : new Date();
	const day = (d.getDay() + 6) % 7; // Monday first
	d.setDate(d.getDate() - day);
	return d;
}

export const load = ({ url, locals }) => {
	const hid = locals.user!.householdId;
	const start = weekStart(url.searchParams.get('week'));
	const end = new Date(start);
	end.setDate(end.getDate() + 6);
	const entries = all<Record<string, any>>(
		`SELECT m.id, m.date, m.meal, m.title, m.note, m.scale, r.id AS recipe_id, r.slug, r.name, r.image
		 FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id WHERE m.household_id = ? AND m.date BETWEEN ? AND ? ORDER BY m.date, m.rowid`,
		hid,
		isoDate(start), isoDate(end)
	);
	return {
		start: isoDate(start), today: isoDate(new Date()), entries, lists: lists(hid),
		rules: mealRules(hid),
		categories: listTerms('category'), tags: listTerms('tag'),
		foods: listRecipeFoods().map((f) => f.name),
		households: all<{ id: string; name: string }>('SELECT id, name FROM households ORDER BY created_at')
	};
};

const validDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const actions = {
	add: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const date = f.get('date');
		const meal = String(f.get('meal') ?? 'dinner');
		const recipe = String(f.get('recipe') ?? '');
		const title = String(f.get('title') ?? '').trim();
		if (!validDate(date) || !(MEALS as readonly string[]).includes(meal)) return fail(400);
		const r = recipe ? get<{ id: string }>('SELECT id FROM recipes WHERE id = ? OR slug = ?', recipe, recipe) : null;
		if (!r && !title) return fail(400, { error: t('Pick a recipe or write a note.') });
		run('INSERT INTO meal_plan (id, date, meal, recipe_id, title, created_by, household_id) VALUES (?,?,?,?,?,?,?)', uid(), date, meal, r?.id ?? null, r ? '' : title, locals.user!.id, locals.user!.householdId);
		emit('mealplan.created', { date, meal }, locals.user!.householdId);
	},
	random: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const date = f.get('date');
		const meal = String(f.get('meal') ?? 'dinner');
		if (!validDate(date) || !(MEALS as readonly string[]).includes(meal)) return fail(400);
		const id = pickRecipe(String(date), meal, locals.user!.householdId);
		if (!id) return fail(400, { error: get('SELECT 1 FROM recipes') ? t('No recipe fits the rule for that day.') : t('Add some recipes first.') });
		run('INSERT INTO meal_plan (id, date, meal, recipe_id, created_by, household_id) VALUES (?,?,?,?,?,?)', uid(), date, meal, id, locals.user!.id, locals.user!.householdId);
		emit('mealplan.created', { date, meal }, locals.user!.householdId);
	},
	fill: async ({ request, locals }) => {
		// "Plan my week": a dinner for every day that doesn't have one yet
		const start = String((await request.formData()).get('start'));
		if (!validDate(start)) return fail(400);
		let n = 0;
		for (let i = 0; i < 7; i++) {
			const d = new Date(start + 'T12:00:00');
			d.setDate(d.getDate() + i);
			const date = isoDate(d);
			if (get("SELECT 1 FROM meal_plan WHERE household_id = ? AND date = ? AND meal = 'dinner'", locals.user!.householdId, date)) continue;
			const id = pickRecipe(date, 'dinner', locals.user!.householdId);
			if (!id) continue;
			run("INSERT INTO meal_plan (id, date, meal, recipe_id, created_by, household_id) VALUES (?,?,'dinner',?,?,?)", uid(), date, id, locals.user!.id, locals.user!.householdId);
			n++;
		}
		if (n) emit('mealplan.created', { week: start, filled: n }, locals.user!.householdId);
		return { filled: n };
	},
	addRule: async ({ request, locals }) => {
		const t = (key: string) => translate(locals.locale, key); // named t so scripts/i18n.mjs extracts the keys
		const f = await request.formData();
		const day = f.get('day') === '' || f.get('day') == null ? null : Number(f.get('day'));
		const meal = String(f.get('meal') || '') || null;
		const many = (k: string) => [...new Set(f.getAll(k).flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean))].slice(0, 50);
		const known = new Set(all<{ id: string }>('SELECT id FROM households').map((h) => h.id));
		const foodNames = listRecipeFoods().map((x) => x.name);
		const foods = (k: string) => splitFoods(f.getAll(k).map(String), foodNames);
		const rule = { categories: many('categories'), tags: many('tags'), foods: foods('foods'), excludeFoods: foods('excludeFoods'), households: many('households').filter((h) => known.has(h)) };
		if (ruleIsEmpty(rule)) return fail(400, { ruleError: t('Pick at least one category, tag, food or household.') });
		run(
			'INSERT INTO meal_rules (id, household_id, day, meal, categories, tags, foods, exclude_foods, households) VALUES (?,?,?,?,?,?,?,?,?)',
			uid(), locals.user!.householdId, day != null && day >= 0 && day <= 6 ? day : null, meal,
			JSON.stringify(rule.categories), JSON.stringify(rule.tags), JSON.stringify(rule.foods), JSON.stringify(rule.excludeFoods), JSON.stringify(rule.households)
		);
	},
	removeRule: async ({ request, locals }) => {
		run('DELETE FROM meal_rules WHERE id = ? AND household_id = ?', String((await request.formData()).get('id')), locals.user!.householdId);
	},
	move: async ({ request, locals }) => {
		const f = await request.formData();
		if (!validDate(f.get('date'))) return fail(400);
		run('UPDATE meal_plan SET date = ?, meal = coalesce(?, meal) WHERE id = ? AND household_id = ?', f.get('date'), f.get('meal') || null, f.get('id'), locals.user!.householdId);
	},
	remove: async ({ request, locals }) => {
		run('DELETE FROM meal_plan WHERE id = ? AND household_id = ?', String((await request.formData()).get('id')), locals.user!.householdId);
	},
	shop: async ({ request, locals }) => {
		const f = await request.formData();
		const start = String(f.get('start'));
		const listId = ensureList(locals.user!.householdId, String(f.get('list') || ''));
		const end = new Date(start + 'T12:00:00');
		end.setDate(end.getDate() + 6);
		const rows = all<{ recipe_id: string; scale: number }>('SELECT recipe_id, scale FROM meal_plan WHERE household_id = ? AND recipe_id IS NOT NULL AND date BETWEEN ? AND ?', locals.user!.householdId, start, isoDate(end));
		let n = 0;
		for (const r of rows) n += addRecipeToList(listId, r.recipe_id, r.scale, { skipPantry: f.get('skipPantry') === '1' });
		return { shopped: n, listId, recipes: rows.length };
	}
};
