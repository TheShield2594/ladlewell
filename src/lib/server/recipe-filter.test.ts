import { beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all } = await import('./db');
const auth = await import('./auth');
const households = await import('./households');
const recipes = await import('./recipes');
const foods = await import('./foods');
const settings = await import('./settings');
const explore = await import('./explore');
const plan = await import('./mealplan');
const { recipeWhere } = await import('./recipe-filter');
type Filter = import('./recipe-filter').RecipeFilter;

const away = households.addHousehold('Away');
const cook = auth.createUser('cook@x.test', 'Cook', 'password1');
const guest = auth.createUser('guest@x.test', 'Guest', 'password1', false, away);
const add = (name: string, d: { tags?: string[]; categories?: string[]; foods?: string[]; minutes?: number; by?: string } = {}) =>
	recipes.saveRecipe(
		{ name, tags: d.tags, categories: d.categories, totalMinutes: d.minutes, ingredients: (d.foods ?? []).map((food) => ({ food })), steps: [{ text: 'Cook.' }] },
		{ userId: d.by ?? cook }
	).id;

let ids: Record<string, string>;
beforeAll(() => {
	foods.saveFood('Tomato', { plural: 'Tomatoes', aliases: ['Love apple'] });
	ids = {
		soup: add('Tomato soup', { tags: ['quick', 'vegan'], categories: ['soup'], foods: ['tomatoes', 'onion'], minutes: 20 }),
		stew: add('Beef stew', { tags: ['slow'], categories: ['dinner'], foods: ['beef', 'onion'], minutes: 180 }),
		salad: add('Summer salad', { tags: ['quick'], categories: ['salad'], foods: ['Tomato', 'cucumber'], by: guest }),
		toast: add('100% toast', { tags: ['vegan'], categories: ['breakfast'], foods: ['bread'] })
	};
});

const names = (...filters: Filter[]) => {
	const { sql, params } = recipeWhere(...filters);
	return all<{ name: string }>(`SELECT r.name FROM recipes r WHERE ${sql} ORDER BY r.name`, ...params).map((r) => r.name);
};

describe('recipe filters', () => {
	it('match any of a kind’s values, or all of them when asked', () => {
		expect(names({ tags: ['quick', 'vegan'] })).toEqual(['100% toast', 'Summer salad', 'Tomato soup']);
		expect(names({ tags: ['quick', 'vegan'], tagsAll: true })).toEqual(['Tomato soup']);
		expect(names({ tags: ['quick', 'vegan'], requireAll: true })).toEqual(['Tomato soup']);
		expect(names({ tags: ['quick', 'vegan'], requireAll: true, tagsAll: false })).toHaveLength(3);
	});

	it('find a food by any of its names, and leave out excluded ones', () => {
		expect(names({ foods: ['Love apple'] })).toEqual(['Summer salad', 'Tomato soup']);
		expect(names({ foods: ['tomato', 'onion'], foodsAll: true })).toEqual(['Tomato soup']);
		expect(names({ excludeFoods: ['tomatoes'] })).toEqual(['100% toast', 'Beef stew']);
		expect(names({ foods: ['LOVE APPLE'] })).toEqual(['Summer salad', 'Tomato soup']);
		expect(names({ foods: ['CUCUMBER'] })).toEqual(['Summer salad']);
		expect(names({ foods: ['love'] })).toEqual([]);
	});

	it('find foods through the index, however many recipes there are', () => {
		const { sql, params } = recipeWhere({ foods: ['tomato'] });
		const plan = all<{ detail: string }>(`EXPLAIN QUERY PLAN SELECT r.id FROM recipes r WHERE ${sql}`, ...params).map((p) => p.detail).join('\n');
		expect(plan).toMatch(/SEARCH i USING (COVERING )?INDEX ri_food/);
	});

	it('search text literally, and narrow by time, household and ids', () => {
		expect(names({ q: '100%' })).toEqual(['100% toast']);
		expect(names({ q: 'onion' })).toEqual(['Beef stew', 'Tomato soup']);
		expect(names({ maxMinutes: 30 })).toEqual(['Tomato soup']);
		expect(names({ households: [away] })).toEqual(['Summer salad']);
		expect(names({ ids: [] })).toEqual([]);
		expect(names({})).toHaveLength(4);
	});

	it('need every filter given to match', () => {
		expect(names({ tags: ['quick'] }, { categories: ['soup', 'dinner'] })).toEqual(['Tomato soup']);
		expect(names({ tags: ['quick'] }, {}, { foods: ['beef'] })).toEqual([]);
	});

	it('match no favorites for someone without an account', () => {
		recipes.setUserRecipe(cook, ids.stew, { favorite: true });
		expect(names({ favoritedBy: cook })).toEqual(['Beef stew']);
		expect(names({ favoritedBy: null })).toEqual([]);
		expect(recipes.listRecipes(null, { favorites: true }).total).toBe(0);
		expect(recipes.listRecipes(cook, { favorites: true }).items.map((r) => r.name)).toEqual(['Beef stew']);
	});
});

describe('explore', () => {
	it('narrows a cookbook’s recipes with the URL’s filters instead of widening them', () => {
		settings.setSetting('publicExplore', true);
		for (const id of Object.values(ids)) recipes.setShared(id, true);
		const book = { tags: ['quick'] };
		const res = (url: string) => explore.exploreRecipes(new URLSearchParams(url), {}, book)!.items.map((r) => r.name).sort();
		expect(res('')).toEqual(['Summer salad', 'Tomato soup']);
		expect(res('tag=vegan')).toEqual(['Tomato soup']);
		expect(res('q=salad')).toEqual(['Summer salad']);
		recipes.setShared(ids.salad, false);
		expect(res('')).toEqual(['Tomato soup']);
	});
});

describe('meal-plan rules', () => {
	it('pick only recipes the rule allows', () => {
		plan.addMealRule('home', { day: null, meal: 'lunch', categories: [], tags: ['quick'], foods: [], excludeFoods: ['tomato'], households: [] });
		expect(plan.pickRecipe('2026-06-01', 'lunch', 'home')).toBeNull();
		plan.addMealRule('home', { day: null, meal: 'dinner', categories: [], tags: [], foods: ['onion'], excludeFoods: ['love apple'], households: [] });
		expect(plan.pickRecipe('2026-06-01', 'dinner', 'home')).toBe(ids.stew);
	});

	it('without a rule, prefer a category named after the meal', () => {
		expect(plan.pickRecipe('2026-06-01', 'breakfast', 'home')).toBe(ids.toast);
	});
});
