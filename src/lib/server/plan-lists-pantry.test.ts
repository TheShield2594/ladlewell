import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all, get, run } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const plan = await import('./mealplan');
const shopping = await import('./shopping');
const pantry = await import('./pantry');
const foods = await import('./foods');

const cook = auth.createUser('cook@x.test', 'Cook', 'password1');
const soup = recipes.saveRecipe({ name: 'Soup', ingredients: [{ quantity: 2, unit: 'cup', food: 'stock' }, { quantity: 1, food: 'onion' }], steps: [{ text: 'Simmer.' }] }, { userId: cook });

describe('meal plan', () => {
	it('adds recipes and notes, moves and removes them, only within the household', () => {
		const a = plan.addMeal('home', cook, { date: '2026-03-02', meal: 'dinner', recipeId: soup.id, scale: 2 });
		const b = plan.addMeal('home', cook, { date: '2026-03-03', meal: 'lunch', title: ' Leftovers ', recipeId: null });
		expect(plan.planEntries('home', '2026-03-02', '2026-03-08').map((m) => [m.date, m.meal, m.slug, m.title, m.scale])).toEqual([
			['2026-03-02', 'dinner', 'soup', '', 2],
			['2026-03-03', 'lunch', null, 'Leftovers', 1]
		]);
		expect(plan.moveMeal('away', a, '2026-03-04')).toBe(false);
		expect(plan.moveMeal('home', a, '2026-03-04', 'lunch')).toBe(true);
		expect(get('SELECT date, meal FROM meal_plan WHERE id = ?', a)).toEqual({ date: '2026-03-04', meal: 'lunch' });
		expect(plan.removeMeal('away', b)).toBe(false);
		expect(plan.removeMeal('home', b)).toBe(true);
	});

	it('fills a week’s empty dinners and puts its recipes on a list', () => {
		plan.addMeal('home', cook, { date: '2026-04-06', meal: 'dinner', title: 'Out' });
		expect(plan.fillWeek('home', cook, '2026-04-06')).toBe(6);
		expect(get<{ n: number }>("SELECT count(*) AS n FROM meal_plan WHERE household_id = 'home' AND date BETWEEN '2026-04-06' AND '2026-04-12' AND meal = 'dinner'")!.n).toBe(7);
		const list = shopping.ensureList('home');
		expect(plan.addWeekToList('home', list, '2026-04-06')).toMatchObject({ recipes: 6 });
		expect(get<{ quantity: number }>("SELECT quantity FROM shopping_items WHERE list_id = ? AND food = 'stock'", list)!.quantity).toBe(12);
		expect(plan.addWeekToList('home', list, 'not a date')).toEqual({ items: 0, recipes: 0 });
	});

	it('repeats a meal, and stops it from a day on', () => {
		const { id, count } = plan.addRepeatingMeal('home', cook, { date: '2028-01-07', meal: 'dinner', recipeId: soup.id, scale: 2 }, 'weekly', '2028-01-28');
		expect(count).toBe(4);
		const planned = () => plan.planEntries('home', '2028-01-01', '2028-02-28').map((m) => [m.date, m.scale]);
		expect(planned()).toEqual([['2028-01-07', 2], ['2028-01-14', 2], ['2028-01-21', 2], ['2028-01-28', 2]]);
		const second = plan.planEntries('home', '2028-01-14', '2028-01-14')[0];
		expect(plan.removeMealSeries('away', second.id)).toEqual([]);
		expect(plan.removeMeal('home', second.id)).toBe(true);
		expect(planned()).toHaveLength(3);
		const third = plan.planEntries('home', '2028-01-21', '2028-01-21')[0];
		expect(plan.removeMealSeries('home', third.id)).toHaveLength(2);
		expect(planned()).toEqual([['2028-01-07', 2]]);
		expect(plan.removeMealSeries('home', id)).toEqual([id]);
		// Once only: an ordinary meal, with nothing to stop.
		const one = plan.addRepeatingMeal('home', cook, { date: '2028-02-01', meal: 'lunch', title: 'Out' }, 'monthly', '2028-02-01');
		expect(one.count).toBe(1);
		expect(plan.planEntries('home', '2028-02-01', '2028-02-01')[0].series_id).toBeNull();
		expect(plan.removeMealSeries('home', one.id)).toEqual([one.id]);
	});

	it('knows its weeks and meals', () => {
		expect(plan.weekDays('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
		expect(plan.isMeal('dinner')).toBe(true);
		expect(plan.isMeal('elevenses')).toBe(false);
	});
});

describe('shopping list operations', () => {
	it('adds, edits, checks and deletes; a replayed add is skipped', () => {
		run("INSERT INTO shopping_lists (id, name, household_id) VALUES ('ops', 'Ops', 'home')");
		expect(shopping.applyListOps('ops', [
			{ op: 'add', id: 'x1', text: '2 lemons' },
			{ op: 'add', id: 'x1', text: '2 lemons' },
			{ op: 'add', id: 'x2', text: 'bread' }
		])).toBe(2);
		expect(all('SELECT id, quantity, food, position FROM shopping_items WHERE list_id = ? ORDER BY position', 'ops')).toEqual([
			{ id: 'x1', quantity: 2, food: 'lemons', position: 1 },
			{ id: 'x2', quantity: null, food: 'bread', position: 2 }
		]);
		shopping.applyListOps('ops', [{ op: 'edit', id: 'x1', text: '3 limes' }, { op: 'check', id: 'x2', checked: true }, { op: 'aisle', id: 'x1', aisle: ' Fruit ' }]);
		expect(get('SELECT quantity, food, aisle FROM shopping_items WHERE id = ?', 'x1')).toEqual({ quantity: 3, food: 'limes', aisle: 'Fruit' });
		shopping.applyListOps('ops', [{ op: 'delete', id: 'x2' }, { op: 'delete', id: 'x1' }]);
		expect(shopping.listItems('ops')).toEqual([]);
	});
});

describe('pantry', () => {
	it('reads typed text, and gives foods their record’s name whichever way they come in', () => {
		foods.saveFood('Tomato', { plural: 'Tomatoes' });
		const typed = pantry.addPantryText('away', '3 tomatoes', { location: 'Fridge' })!;
		const api = pantry.addPantryItem('away', { food: 'Tomatoes', quantity: 1 });
		expect(get('SELECT food, quantity, location FROM pantry_items WHERE id = ?', typed)).toEqual({ food: 'Tomato', quantity: 3, location: 'Fridge' });
		expect(get('SELECT food FROM pantry_items WHERE id = ?', api)).toEqual({ food: 'Tomato' });
		expect(pantry.addPantryText('away', '   ')).toBeNull();
	});

	it('puts a list away, merging with what is there, and restocks what ran low', () => {
		run("INSERT INTO households (id, name) VALUES ('flat', 'Flat')");
		const rice = pantry.addPantryItem('flat', { food: 'rice', quantity: 1, unit: 'kg', minimum_quantity: 2 });
		run("INSERT INTO shopping_lists (id, name, household_id) VALUES ('wk', 'Week', 'flat')");
		shopping.addListItem('wk', { food: 'rice', quantity: 1, unit: 'kg' });
		shopping.addListItem('wk', { food: 'milk' });
		run("UPDATE shopping_items SET checked = 1 WHERE list_id = 'wk'");
		expect(pantry.putAway('flat', 'wk')).toBe(2);
		expect(get('SELECT quantity FROM pantry_items WHERE id = ?', rice)).toEqual({ quantity: 2 });
		expect(get<{ n: number }>("SELECT count(*) AS n FROM shopping_items WHERE list_id = 'wk'")!.n).toBe(0);

		expect(pantry.useOne('flat', rice)).toBe(true);
		expect(pantry.restock('flat', 'wk')).toBe(1);
		expect(get("SELECT food, quantity, unit, position FROM shopping_items WHERE list_id = 'wk'")).toEqual({ food: 'rice', quantity: 1, unit: 'kg', position: 1 });
		pantry.restock('flat', 'wk');
		expect(get<{ n: number }>("SELECT count(*) AS n FROM shopping_items WHERE list_id = 'wk'")!.n).toBe(1);
	});

	it('suggests recipes from what is on hand', () => {
		run("INSERT INTO households (id, name) VALUES ('cabin', 'Cabin')");
		expect(pantry.recipeIdeas('cabin', [], pantry.kitchenTools('cabin'))).toEqual([]);
		pantry.addPantryItem('cabin', { food: 'stock' });
		const ideas = pantry.recipeIdeas('cabin', ['onions'], pantry.kitchenTools('cabin'));
		expect(ideas.map((i) => [i.slug, i.have.length, i.missing.length])).toEqual([['soup', 2, 0]]);
	});
});

describe('a day’s plan', () => {
	it('comes in meal order, with how long each recipe takes', () => {
		run('UPDATE recipes SET total_minutes = 25 WHERE id = ?', soup.id);
		plan.addMeal('home', cook, { date: '2026-05-01', meal: 'dessert', title: 'Fruit' });
		plan.addMeal('home', cook, { date: '2026-05-01', meal: 'dinner', recipeId: soup.id });
		plan.addMeal('home', cook, { date: '2026-05-01', meal: 'breakfast', title: 'Toast' });
		expect(plan.planEntries('home', '2026-05-01', '2026-05-01').map((m) => [m.meal, m.minutes])).toEqual([
			['breakfast', null], ['dinner', 25], ['dessert', null]
		]);
	});
});

describe('lists', () => {
	it('are made and deleted only within their household', () => {
		run("INSERT OR IGNORE INTO households (id, name) VALUES ('other', 'Other')");
		const id = shopping.createList('home', 'Party');
		shopping.addListItem(id, { food: 'Ice' });
		shopping.deleteList(id, 'other');
		expect(shopping.ownList(id, 'home')?.name).toBe('Party');
		shopping.deleteList(id, 'home');
		expect(shopping.ownList(id, 'home')).toBeNull();
		expect(get('SELECT 1 FROM shopping_items WHERE list_id = ?', id)).toBeUndefined();
	});
});

describe('a list batch that fails', () => {
	it('undoes a remembered aisle everywhere, cache included', () => {
		const list = shopping.createList('home', 'Rollback');
		const item = shopping.addListItem(list, { food: 'Quinoa' });
		const before = shopping.guessAisle('Quinoa');
		expect(() => shopping.applyListOps(list, [{ op: 'aisle', id: item, aisle: 'Grains', remember: true }, null as never])).toThrow();
		expect(shopping.guessAisle('Quinoa')).toBe(before);
	});
});

describe('a list’s version', () => {
	it('changes with anything the list shows, and only then', () => {
		const list = shopping.ensureList('home');
		const seen = [shopping.listVersion(list)];
		const changed = () => { const v = shopping.listVersion(list); const is = !seen.includes(v); seen.push(v); return is; };
		expect(changed()).toBe(false);
		const id = crypto.randomUUID();
		shopping.applyListOps(list, [{ op: 'add', id, text: '2 lemons' }]);
		expect(changed()).toBe(true);
		shopping.applyListOps(list, [{ op: 'check', id, checked: true }]);
		expect(changed()).toBe(true);
		shopping.addRecipeToList(list, soup.id);
		expect(changed()).toBe(true);
		run('UPDATE recipes SET name = ? WHERE id = ?', 'Soup, renamed', soup.id);
		expect(changed()).toBe(true);
		run('UPDATE shopping_lists SET name = ? WHERE id = ?', 'Saturday', list);
		expect(changed()).toBe(true);
		expect(changed()).toBe(false);
	});
});
