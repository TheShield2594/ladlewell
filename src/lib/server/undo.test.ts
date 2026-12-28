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

const cook = auth.createUser('cook@x.test', 'Cook', 'password1');
const save = (name: string) => recipes.saveRecipe({ name, ingredients: [{ quantity: 2, unit: 'cup', food: 'stock' }, { quantity: 1, food: 'onion' }], steps: [] }, { userId: cook });
const soup = save('Soup');

describe('undoing a delete', () => {
	it('puts a pantry item back as it was, once, and only for its household', () => {
		const id = pantry.addPantryItem('home', { food: 'rice', quantity: 2, unit: 'kg', location: 'Cupboard', expires_on: '2030-01-01', minimum_quantity: 1, note: 'brown' });
		const before = get('SELECT * FROM pantry_items WHERE id = ?', id);
		expect(pantry.removePantryItem('away', id)).toBeNull();
		expect(pantry.removePantryItem('home', id)).toBe('rice');
		expect(pantry.restorePantryItem('away', id)).toBe(false);
		expect(pantry.restorePantryItem('home', id)).toBe(true);
		expect(get('SELECT * FROM pantry_items WHERE id = ?', id)).toEqual(before);
		expect(pantry.restorePantryItem('home', id)).toBe(false);
	});

	it('puts a whole series of meals back', () => {
		const { id } = plan.addRepeatingMeal('home', cook, { date: '2028-01-07', meal: 'dinner', recipeId: soup.id, scale: 2 }, 'weekly', '2028-01-28');
		const before = all('SELECT * FROM meal_plan ORDER BY date');
		expect(plan.mealName('home', id)).toBe('Soup');
		const ids = plan.removeMealSeries('home', id);
		expect(plan.planEntries('home', '2028-01-01', '2028-02-01')).toEqual([]);
		expect(plan.restoreMeals('away', ids)).toBe(0);
		expect(plan.restoreMeals('home', ids)).toBe(4);
		expect(all('SELECT * FROM meal_plan ORDER BY date')).toEqual(before);
	});

	it('puts list items back with the recipe they came from', () => {
		const list = shopping.ensureList('home');
		shopping.addRecipeToList(list, soup.id, 3);
		const items = shopping.listItems(list);
		const refs = shopping.listRecipeRefs(list);
		const ids = items.map((i) => i.id);
		shopping.applyListOps(list, ids.map((id) => ({ op: 'delete', id })));
		expect([shopping.listItems(list), shopping.listRecipeRefs(list)]).toEqual([[], []]);
		const other = shopping.createList('home', 'Other');
		expect(shopping.applyListOps(other, [{ op: 'restore', id: ids[0] }])).toBe(0);
		const restore = ids.map((id) => ({ op: 'restore' as const, id }));
		expect(shopping.applyListOps(list, [...restore, ...restore])).toBe(2);
		expect(shopping.listItems(list)).toEqual(items);
		expect(shopping.listRecipeRefs(list)).toEqual(refs);
		// Still the recipe's: taking it off takes them along.
		expect(shopping.removeRecipeFromList(list, soup.id)).toBe(2);
		expect(shopping.listItems(list)).toEqual([]);
	});

	it('drops the link to a recipe that is gone, and forgets after a day', () => {
		const stew = save('Stew');
		const list = shopping.createList('home', 'Stew');
		shopping.addRecipeToList(list, stew.id);
		const [a, b] = shopping.listItems(list).map((i) => i.id);
		shopping.applyListOps(list, [{ op: 'delete', id: a }]);
		recipes.purgeRecipe(stew.id);
		expect(shopping.applyListOps(list, [{ op: 'restore', id: a }])).toBe(1);
		expect(get('SELECT recipe_id FROM shopping_items WHERE id = ?', a)).toEqual({ recipe_id: null });
		shopping.applyListOps(list, [{ op: 'delete', id: a }]);
		run("UPDATE removed_rows SET removed_at = datetime('now', '-2 days')");
		shopping.applyListOps(list, [{ op: 'delete', id: b }]);
		expect(all('SELECT id FROM removed_rows')).toEqual([{ id: b }]);
	});
});
