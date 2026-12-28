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
		expect(shopping.applyListOps(other, [{ op: 'restore', id: ids[0] }]).applied).toBe(0);
		const restore = ids.map((id) => ({ op: 'restore' as const, id }));
		expect(shopping.applyListOps(list, [...restore, ...restore]).applied).toBe(2);
		expect(shopping.listItems(list)).toEqual(items);
		expect(shopping.listRecipeRefs(list)).toEqual(refs);
		// Still the recipe's: taking it off takes them along.
		expect(shopping.removeRecipeFromList(list, soup.id)).toBe(2);
		expect(shopping.listItems(list)).toEqual([]);
	});

	it('gives a recipe its scale back once, on top of what was added since', () => {
		const list = shopping.createList('home', 'Scale');
		const scales = () => shopping.listRecipeRefs(list).map((r) => r.scale);
		const undo = (id: string) => shopping.applyListOps(list, [{ op: 'restore', id }]);
		for (const look of [scales, () => {}]) { // whether or not the list was looked at in between
			shopping.addRecipeToList(list, soup.id, 3);
			const [a, b] = shopping.listItems(list).map((i) => i.id);
			shopping.applyListOps(list, [{ op: 'delete', id: a }, { op: 'delete', id: b }]);
			look();
			shopping.addRecipeToList(list, soup.id, 2);
			expect(scales()).toEqual([2]);
			undo(a);
			expect(scales()).toEqual([5]);
			undo(b);
			expect(scales()).toEqual([5]);
			shopping.applyListOps(list, shopping.listItems(list).map((i) => ({ op: 'delete', id: i.id })));
			expect(scales()).toEqual([]);
		}
	});

	it('leaves a scale alone while the recipe never left the list', () => {
		const list = shopping.createList('home', 'Partly');
		shopping.addRecipeToList(list, soup.id, 3);
		const [a] = shopping.listItems(list).map((i) => i.id);
		shopping.applyListOps(list, [{ op: 'delete', id: a }]);
		shopping.addRecipeToList(list, soup.id, 2);
		shopping.applyListOps(list, [{ op: 'restore', id: a }]);
		expect(shopping.listRecipeRefs(list).map((r) => r.scale)).toEqual([5]);
	});

	it('puts a recipe back in its place', () => {
		const other = recipes.saveRecipe({ name: 'Pie', ingredients: [{ quantity: 1, food: 'apple' }], steps: [] }, { userId: cook });
		const list = shopping.createList('home', 'Order');
		shopping.addRecipeToList(list, soup.id);
		shopping.addRecipeToList(list, other.id);
		const ids = shopping.listItems(list).filter((i) => i.recipe_id === soup.id).map((i) => i.id);
		shopping.applyListOps(list, ids.map((id) => ({ op: 'delete', id })));
		expect(shopping.listRecipeRefs(list).map((r) => r.name)).toEqual(['Pie']);
		shopping.applyListOps(list, ids.map((id) => ({ op: 'restore', id })));
		expect(shopping.listRecipeRefs(list).map((r) => r.name)).toEqual(['Soup', 'Pie']);
	});

	it('names the items it can’t bring back, but not those already back', () => {
		const list = shopping.createList('home', 'Late');
		shopping.applyListOps(list, [{ op: 'add', id: 'late-1', text: 'milk' }, { op: 'add', id: 'late-2', text: 'eggs' }]);
		shopping.applyListOps(list, [{ op: 'delete', id: 'late-1' }]);
		run("UPDATE removed_rows SET removed_at = datetime('now', '-2 days')");
		shopping.applyListOps(list, [{ op: 'delete', id: 'late-2' }]);
		expect(shopping.applyListOps(list, [{ op: 'restore', id: 'late-1' }, { op: 'restore', id: 'late-2' }, { op: 'restore', id: 'late-2' }])).toEqual({ applied: 1, gone: ['late-1'] });
	});

	it('drops the link to a recipe that is gone, and forgets after a day', () => {
		const stew = save('Stew');
		const list = shopping.createList('home', 'Stew');
		shopping.addRecipeToList(list, stew.id);
		const [a, b] = shopping.listItems(list).map((i) => i.id);
		shopping.applyListOps(list, [{ op: 'delete', id: a }]);
		recipes.purgeRecipe(stew.id);
		expect(shopping.applyListOps(list, [{ op: 'restore', id: a }]).applied).toBe(1);
		expect(get('SELECT recipe_id FROM shopping_items WHERE id = ?', a)).toEqual({ recipe_id: null });
		shopping.applyListOps(list, [{ op: 'delete', id: a }]);
		run("UPDATE removed_rows SET removed_at = datetime('now', '-2 days')");
		shopping.applyListOps(list, [{ op: 'delete', id: b }]);
		expect(all('SELECT id FROM removed_rows')).toEqual([{ id: b }]);
	});
});
