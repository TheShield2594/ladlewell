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
const applyOps = (list: string, ops: Parameters<typeof shopping.applyListOps>[1]) => shopping.applyListOps(list, ops, { remember: true });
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
		expect(applyOps('ops', [
			{ op: 'add', id: 'x1', text: '2 lemons' },
			{ op: 'add', id: 'x1', text: '2 lemons' },
			{ op: 'add', id: 'x2', text: 'bread' }
		]).applied).toBe(2);
		expect(all('SELECT id, quantity, food, position FROM shopping_items WHERE list_id = ? ORDER BY position', 'ops')).toEqual([
			{ id: 'x1', quantity: 2, food: 'lemons', position: 1 },
			{ id: 'x2', quantity: null, food: 'bread', position: 2 }
		]);
		applyOps('ops', [{ op: 'edit', id: 'x1', text: '3 limes' }, { op: 'check', id: 'x2', checked: true }, { op: 'aisle', id: 'x1', aisle: ' Fruit ' }]);
		expect(get('SELECT quantity, food, aisle FROM shopping_items WHERE id = ?', 'x1')).toEqual({ quantity: 3, food: 'limes', aisle: 'Fruit' });
		applyOps('ops', [{ op: 'delete', id: 'x2' }, { op: 'delete', id: 'x1' }]);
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
		expect(() => applyOps(list, [{ op: 'aisle', id: item, aisle: 'Grains', remember: true }, null as never])).toThrow();
		expect(shopping.guessAisle('Quinoa')).toBe(before);
	});
});

describe('an aisle to remember', () => {
	it('needs the manage permission; without it only the item moves', () => {
		const list = shopping.createList('home', 'Aisles');
		const item = shopping.addListItem(list, { food: 'Farro' });
		const op = { op: 'aisle' as const, id: item, aisle: 'Grains', remember: true };
		expect(shopping.applyListOps(list, [op], { remember: false }).applied).toBe(1);
		expect(shopping.listItems(list)[0].aisle).toBe('Grains');
		expect(shopping.guessAisle('Farro')).toBeNull();
		shopping.applyListOps(list, [op], { remember: true });
		expect(shopping.guessAisle('Farro')).toBe('Grains');
	});
});

describe('recipe ideas', () => {
	it('put what uses up food that expires soon first, but not food past its date', () => {
		run("INSERT INTO households (id, name) VALUES ('larder', 'Larder')");
		const add = (name: string, foods: string[]) => recipes.saveRecipe({ name, ingredients: foods.map((food) => ({ food })), steps: [] }, { userId: cook });
		add('Idea rice bowl', ['wild rice', 'tamarind']);
		add('Idea curry', ['wild rice', 'paneer', 'galangal']);
		add('Idea salad', ['tamarind', 'endive', 'jicama']);
		add('Idea stew', ['wild rice', 'okra', 'jicama']);
		for (const [food, expires_on] of [['wild rice', null], ['tamarind', '2027-01-01'], ['endive', '2026-03-05'], ['paneer', '2026-03-03'], ['okra', '2026-03-01']] as const)
			pantry.addPantryItem('larder', { food, expires_on });
		const ideas = pantry.recipeIdeas('larder', [], pantry.kitchenTools('larder'), '2026-03-02').filter((i) => i.name.startsWith('Idea'));
		expect(ideas.map((i) => [i.name, i.useUp])).toEqual([
			['Idea curry', [{ food: 'paneer', by: '2026-03-03' }]],
			['Idea salad', [{ food: 'endive', by: '2026-03-05' }]],
			['Idea rice bowl', []],
			['Idea stew', []]
		]);
	});
});

describe('a list’s version', () => {
	it('changes with anything the list shows, and only then', () => {
		const list = shopping.ensureList('home');
		const seen = [shopping.listVersion(list)];
		const changed = () => { const v = shopping.listVersion(list); const is = !seen.includes(v); seen.push(v); return is; };
		expect(changed()).toBe(false);
		const id = crypto.randomUUID();
		applyOps(list, [{ op: 'add', id, text: '2 lemons' }]);
		expect(changed()).toBe(true);
		applyOps(list, [{ op: 'check', id, checked: true }]);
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

describe('amounts of the same food', () => {
	run("INSERT INTO households (id, name) VALUES ('amounts', 'Amounts')");
	const make = (name: string, ...ingredients: { quantity?: number; unit?: string; food: string }[]) => recipes.saveRecipe({ name, ingredients, steps: [] }, { userId: cook }).id;
	const rows = (list: string) => all('SELECT quantity, unit, food FROM shopping_items WHERE list_id = ? ORDER BY position', list);
	const inPantry = (food: string) => all('SELECT quantity, unit, expires_on FROM pantry_items WHERE household_id = ? AND food = ? ORDER BY rowid', 'amounts', food);
	const buy = (list: string, item: Parameters<typeof shopping.addListItem>[1]) => {
		shopping.addListItem(list, item);
		run('UPDATE shopping_items SET checked = 1 WHERE list_id = ?', list);
		pantry.putAway('amounts', list);
	};

	it('merge on a list across units, and come off again', () => {
		const list = shopping.createList('amounts', 'Merge');
		const jam = make('Jam', { quantity: 500, unit: 'g', food: 'sugar' }, { quantity: 1, unit: 'clove', food: 'garlic' }, { quantity: 1, unit: 'cans', food: 'plums' }, { quantity: 1, unit: 'cup', food: 'flour' });
		const syrup = make('Syrup', { quantity: 1, unit: 'kg', food: 'sugar' }, { quantity: 2, unit: 'cloves', food: 'garlic' }, { quantity: 2, unit: 'can', food: 'plums' }, { quantity: 50, unit: 'g', food: 'flour' });
		shopping.addRecipeToList(list, jam);
		shopping.addRecipeToList(list, syrup);
		expect(rows(list)).toEqual([
			{ quantity: 1.5, unit: 'kg', food: 'sugar' }, { quantity: 3, unit: 'clove', food: 'garlic' }, { quantity: 3, unit: 'cans', food: 'plums' },
			{ quantity: 1, unit: 'cup', food: 'flour' }, { quantity: 50, unit: 'g', food: 'flour' }
		]);
		shopping.removeRecipeFromList(list, syrup);
		expect(rows(list)[0]).toEqual({ quantity: 0.5, unit: 'kg', food: 'sugar' });
		shopping.removeRecipeFromList(list, jam);
		expect(rows(list)).toEqual([]);
	});

	it('go into the row that ran out, which then isn’t bought again', () => {
		const list = shopping.createList('amounts', 'Refill');
		pantry.addPantryItem('amounts', { food: 'basmati', quantity: 0, unit: 'g', minimum_quantity: 500, expires_on: '2020-01-01' });
		buy(list, { food: 'basmati', quantity: 1, unit: 'kg' });
		expect(inPantry('basmati')).toEqual([{ quantity: 1000, unit: 'g', expires_on: null }]);
		pantry.addPantryItem('amounts', { food: 'oats', quantity: 200, unit: 'g', expires_on: '2031-01-01' });
		buy(list, { food: 'Oats', quantity: 1, unit: 'kg' });
		expect(inPantry('oats')).toEqual([{ quantity: 1200, unit: 'g', expires_on: '2031-01-01' }]);
		// Restocked without an amount, as an empty row with no minimum is.
		pantry.addPantryItem('amounts', { food: 'yeast', quantity: 0 });
		expect(pantry.restock('amounts', list)).toBe(1);
		buy(list, { food: 'soap' });
		expect(inPantry('yeast')).toEqual([{ quantity: null, unit: null, expires_on: null }]);
		expect(pantry.restock('amounts', list)).toBe(0);
	});

	it('are restocked as needed by weight, and by at least one otherwise', () => {
		const list = shopping.createList('amounts', 'Restock');
		pantry.addPantryItem('amounts', { food: 'coffee', quantity: 0.7, unit: 'kg', minimum_quantity: 1 });
		pantry.addPantryItem('amounts', { food: 'lemon', quantity: 0.5, minimum_quantity: 1 });
		pantry.restock('amounts', list);
		expect(rows(list)).toEqual([{ quantity: 0.3, unit: 'kg', food: 'coffee' }, { quantity: 1, unit: null, food: 'lemon' }]);
	});

	it('are left off a list only as far as the pantry covers them, counting its stock once', () => {
		const skip = { skipPantry: true };
		pantry.addPantryItem('amounts', { food: 'spelt', quantity: 1, unit: 'kg' });
		pantry.addPantryItem('amounts', { food: 'nutmeg' });
		const loaf = make('Loaf', { quantity: 600, unit: 'g', food: 'spelt' }, { quantity: 1, unit: 'tsp', food: 'nutmeg' });
		const cups = make('Cups', { quantity: 2, unit: 'cup', food: 'spelt' });
		const one = shopping.createList('amounts', 'One');
		expect(shopping.addRecipesToList(one, [{ id: loaf, scale: 1 }], skip)).toEqual({ items: 0, recipes: 1 });
		const two = shopping.createList('amounts', 'Two');
		expect(shopping.addRecipesToList(two, [{ id: loaf, scale: 1 }, { id: loaf, scale: 1 }], skip)).toEqual({ items: 1, recipes: 2 });
		expect(rows(two)).toEqual([{ quantity: 200, unit: 'g', food: 'spelt' }]);
		expect(shopping.listRecipeRefs(two)).toMatchObject([{ id: loaf, scale: 2 }]);
		// Also for a recipe the pantry covers in full the first time.
		const big = make('Big loaf', { quantity: 1, unit: 'kg', food: 'spelt' });
		const four = shopping.createList('amounts', 'Four');
		shopping.addRecipesToList(four, [{ id: big, scale: 1 }, { id: big, scale: 1 }], skip);
		expect(shopping.listRecipeRefs(four)).toMatchObject([{ id: big, scale: 2 }]);
		// Cups of something kept by weight can't be compared, so having it counts.
		expect(shopping.addRecipeToList(shopping.createList('amounts', 'Three'), cups, 1, skip)).toBe(0);
	});

	it('leave a day whose dinner is in the trash to be filled, and out of the shopping', () => {
		const gone = make('Gone', { food: 'eel' });
		plan.addMeal('amounts', cook, { date: '2029-01-01', meal: 'dinner', recipeId: gone });
		recipes.trashRecipe(gone, cook);
		const list = shopping.createList('amounts', 'Week');
		expect(plan.addWeekToList('amounts', list, '2029-01-01')).toEqual({ items: 0, recipes: 0 });
		expect(plan.fillWeek('amounts', cook, '2029-01-01')).toBe(7);
	});
});
