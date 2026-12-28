import { beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ingredientColumns, ingredientText, substitutesOf, convertTo } from '$lib/format';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all, get, run, uid } = await import('./db');
const foods = await import('./foods');
const { seedDefaults } = await import('./seed');
const { saveRecipe, getRecipe } = await import('./recipes');
const shopping = await import('./shopping');
const { pantryUsage, usePantry } = await import('./pantry');

const list = () => shopping.ensureList('home');
const items = (listId: string) =>
	all<{ id: string; food: string; quantity: number | null; unit: string | null; aisle: string | null }>('SELECT id, food, quantity, unit, aisle FROM shopping_items WHERE list_id = ? ORDER BY position', listId);

beforeAll(() => {
	seedDefaults('en');
	foods.saveFood('tomato', { aliases: 'roma tomato; plum tomatoes' });
	foods.saveUnit('Teelöffel', { plural: 'Teelöffel', abbreviation: 'TL', useAbbreviation: true });
});

describe('food and unit records', () => {
	it('reads plurals, aliases and abbreviations as the record', () => {
		expect(foods.canonFood('Tomatoes')).toBe('tomato');
		expect(foods.canonFood('plum tomatoes')).toBe('tomato');
		expect(foods.canonUnit('tsp')).toBe('teaspoon');
		expect(foods.canonUnit('TL')).toBe('Teelöffel');
		expect(foods.canonUnit('tl')).toBe('tl'); // abbreviations are case-sensitive
		expect(foods.canonFood('dragon fruit')).toBe('dragon fruit');
	});

	it('splits off units the parser does not know', () => {
		expect(foods.normalizeIngredient({ quantity: 2, unit: null, food: 'TL Salz' })).toEqual({ quantity: 2, unit: 'Teelöffel', food: 'Salz' });
		expect(foods.normalizeIngredient({ quantity: null, unit: null, food: 'TL Salz' }).unit).toBe(null);
	});

	it('stores recipes under the record names and shows plurals and abbreviations', () => {
		const { id } = saveRecipe({
			name: 'Tomato toast',
			ingredients: [
				{ quantity: 3, unit: null, food: 'tomatoes', substitutes: ['cherry tomatoes'] },
				{ quantity: 2, unit: 'tablespoons', food: 'olive oil' },
				{ quantity: 250, unit: 'grams', food: 'bread' }
			],
			steps: [{ text: 'Toast.' }]
		});
		const r = getRecipe(id)!;
		expect(r.ingredients[0].food).toBe('tomato');
		expect(r.ingredients[1].unit).toBe('tablespoon');
		expect(ingredientColumns(r.ingredients[0]).what).toBe('tomatoes');
		expect(ingredientColumns(r.ingredients[0], 1 / 3).what).toBe('tomato');
		expect(ingredientColumns(r.ingredients[1]).amount).toBe('2 tbsp');
		expect(ingredientText(r.ingredients[2], 0.501)).toBe('125.25 g bread');
		expect(substitutesOf(r.ingredients[0])).toEqual(['cherry tomatoes']);
	});

	it('adds food substitutes to what a line shows, without repeats', () => {
		foods.saveFood('olive oil', { substitutes: 'sunflower oil; Cherry tomatoes' });
		const r = getRecipe('tomato-toast')!;
		expect(substitutesOf({ ...r.ingredients[1] })).toEqual(['sunflower oil', 'Cherry tomatoes']);
		expect(substitutesOf({ ...r.ingredients[0], meta: { foodSubstitutes: ['Cherry tomatoes', 'salsa'] } })).toEqual(['cherry tomatoes', 'salsa']);
	});

	it('keeps a food record and its aisle through a rename', async () => {
		const { renameText, setAisle } = await import('./organize');
		setAisle('dragon fruit', 'Exotic');
		expect(shopping.guessAisle('Dragon Fruit')).toBe('Exotic');
		renameText('food', 'dragon fruit', 'pitaya');
		expect(shopping.guessAisle('pitaya')).toBe('Exotic');
		expect(get('SELECT 1 FROM labels WHERE name = ?', 'Exotic')).toBeTruthy();
	});

	it('renames and deletes labels everywhere', () => {
		const l = list();
		shopping.setLabelOrder(l, ['Bakery', 'Exotic', 'Produce']);
		foods.renameLabel('Exotic', 'Tropical');
		expect(foods.foodRecord('pitaya')?.label).toBe('Tropical');
		expect(shopping.labelOrder(l)).toEqual(['Bakery', 'Tropical', 'Produce']);
		foods.deleteLabel('Tropical');
		expect(foods.foodRecord('pitaya')?.label).toBe(null);
		expect(shopping.labelOrder(l)).toEqual(['Bakery', 'Produce']);
	});

	it('seeds each language once', () => {
		const before = (get<{ n: number }>('SELECT count(*) AS n FROM units')?.n ?? 0);
		expect(seedDefaults('en')).toBe(0);
		expect(seedDefaults('de')).toBeGreaterThan(20);
		expect((get<{ n: number }>('SELECT count(*) AS n FROM units')?.n ?? 0)).toBeGreaterThan(before);
		expect(foods.canonFood('Eier')).toBe('Ei');
	});
});

describe('shopping list recipes', () => {
	it('merges plurals and takes back only what a recipe added', () => {
		const l = list();
		run('DELETE FROM shopping_items WHERE list_id = ?', l);
		const a = saveRecipe({ name: 'Salsa', ingredients: [{ quantity: 4, food: 'tomatoes' }, { quantity: 1, food: 'onion' }], steps: [] });
		const b = saveRecipe({ name: 'Salad', ingredients: [{ quantity: 2, food: 'tomato' }, { food: 'salt', note: 'to taste' }], steps: [] });
		run('INSERT INTO shopping_items (id, list_id, position, quantity, food) VALUES (?,?,?,?,?)', uid(), l, 0, 1, 'tomato');
		shopping.addRecipeToList(l, a.id, 1);
		shopping.addRecipeToList(l, b.id, 0.5);
		expect(items(l).find((i) => i.food === 'tomato')?.quantity).toBe(1 + 4 + 1);
		expect(shopping.listRecipeRefs(l).map((r) => [r.name, r.scale])).toEqual([['Salsa', 1], ['Salad', 0.5]]);

		shopping.removeRecipeFromList(l, a.id);
		expect(items(l).map((i) => [i.food, i.quantity])).toEqual([['tomato', 2], ['salt', null]]);
		shopping.removeRecipeFromList(l, b.id);
		expect(items(l).map((i) => [i.food, i.quantity])).toEqual([['tomato', 1]]);
		expect(shopping.listRecipeRefs(l)).toEqual([]);
	});

	it('adds a recipe twice and removes both servings at once', () => {
		const l = list();
		run('DELETE FROM shopping_items WHERE list_id = ?', l);
		const r = getRecipe('salsa')!;
		shopping.addRecipeToList(l, r.id, 1);
		shopping.addRecipeToList(l, r.id, 1);
		expect(items(l).find((i) => i.food === 'tomato')?.quantity).toBe(8);
		expect(shopping.listRecipeRefs(l)[0].scale).toBe(2);
		shopping.removeRecipeFromList(l, r.id);
		expect(items(l)).toEqual([]);
	});

	it('skips foods marked as always on hand', () => {
		const l = list();
		foods.saveFood('onion', { onHand: true });
		const n = shopping.addRecipeToList(l, getRecipe('salsa')!.id, 1, { skipPantry: true });
		expect(n).toBe(1);
		foods.saveFood('onion', { onHand: false });
	});
});

describe('using the pantry when cooking', () => {
	it('matches by name, converts units and deducts', () => {
		run('DELETE FROM pantry_items');
		const rice = uid();
		const eggs = uid();
		const flour = uid();
		run('INSERT INTO pantry_items (id, food, quantity, unit, household_id) VALUES (?,?,?,?,?)', rice, 'Rice', 1, 'kg', 'home');
		run('INSERT INTO pantry_items (id, food, quantity, unit, household_id) VALUES (?,?,?,?,?)', eggs, 'eggs', 6, null, 'home');
		run('INSERT INTO pantry_items (id, food, quantity, unit, household_id) VALUES (?,?,?,?,?)', flour, 'all-purpose flour', null, null, 'home');
		const r = saveRecipe({
			name: 'Fried rice',
			ingredients: [{ quantity: 300, unit: 'g', food: 'rice' }, { quantity: 2, food: 'egg' }, { quantity: 1, unit: 'cup', food: 'all-purpose flour' }, { quantity: 1, food: 'leek' }],
			steps: []
		});
		const use = pantryUsage(r.id, 'home', 2);
		expect(use.map((u) => [u.index, u.pantryId, u.use])).toEqual([[0, rice, 0.6], [1, eggs, 4], [2, flour, null]]);
		expect(usePantry('home', [{ id: rice, quantity: 0.6 }, { id: eggs, quantity: 10 }, { id: flour, quantity: 1 }])).toBe(2);
		expect(get<{ q: number }>('SELECT quantity AS q FROM pantry_items WHERE id = ?', rice)?.q).toBeCloseTo(0.4);
		expect(get<{ q: number }>('SELECT quantity AS q FROM pantry_items WHERE id = ?', eggs)?.q).toBe(0);
		expect(usePantry('other-household', [{ id: rice, quantity: 0.1 }])).toBe(0);
	});

	it('converts only within weights or volumes', () => {
		expect(convertTo(1, 'kg', 'g')).toBe(1000);
		expect(convertTo(2, 'tbsp', 'tbsp')).toBe(2);
		expect(convertTo(1, 'cup', 'g')).toBe(null);
		expect(convertTo(3, null, null)).toBe(3);
	});
});

describe('review fixes', () => {
	it('reads multi-word units and converts record names', () => {
		seedDefaults('fr');
		expect(foods.normalizeIngredient({ quantity: 2, unit: null, food: 'cuillères à soupe huile' })).toEqual({ quantity: 2, unit: 'cuillère à soupe', food: 'huile' });
		foods.saveUnit('heaped dessert spoon of dry', { aliases: ['big heaped dessert spoon of dry'] });
		expect(foods.normalizeIngredient({ quantity: 1, unit: null, food: 'big heaped dessert spoon of dry rice' })).toMatchObject({ unit: 'heaped dessert spoon of dry', food: 'rice' });
		expect(foods.physicalUnit('Kilogramm')).toBe('kg');
		expect(foods.physicalUnit('cuillère à soupe')).toBe('c. à s.');
		expect(convertTo(300, foods.physicalUnit('Gramm'), foods.physicalUnit('Kilogramm'))).toBeCloseTo(0.3);
		expect(ingredientColumns({ quantity: 500, unit: 'Gramm', food: 'Mehl', meta: { unitAbbreviation: 'g', useAbbreviation: true } }, 1, 'us').amount).toBe('1 lb');
	});

	it('writes editor lines that read back as the same unit', async () => {
		const { ingredientsToText, textToIngredients } = await import('$lib/editor');
		const r = saveRecipe({ name: 'Vinaigrette', ingredients: [{ quantity: 2, unit: 'cuillère à soupe', food: 'huile' }], steps: [] });
		const text = ingredientsToText(getRecipe(r.id)!.ingredients);
		expect(text).not.toContain('c. à s.');
		const again = saveRecipe({ name: 'Vinaigrette', ingredients: textToIngredients(text.replace(/^2/, '3')), steps: [] }, { id: r.id });
		expect(getRecipe(again.id)!.ingredients[0]).toMatchObject({ quantity: 3, unit: 'cuillère à soupe', food: 'huile' });
	});

	it('moves open items in every spelling of a food to its aisle', async () => {
		const { setAisle } = await import('./organize');
		const l = list();
		run('DELETE FROM shopping_items WHERE list_id = ?', l);
		run('INSERT INTO shopping_items (id, list_id, food) VALUES (?,?,?)', uid(), l, 'tomatoes');
		setAisle('tomatoes', 'Market');
		expect(items(l)[0].aisle).toBe('Market');
	});

	it('counts a recipe once and renames every spelling with its record', async () => {
		const { foods: foodList, renameText } = await import('./organize');
		saveRecipe({ name: 'Hummus', ingredients: [{ quantity: 1, food: 'chickpeas zz' }, { quantity: 2, food: 'chickpea zz' }], steps: [] });
		run("UPDATE recipe_ingredients SET food = 'chickpeas zz' WHERE food = 'chickpea zz' AND position = 0");
		foods.saveFood('chickpea zz', { plural: 'chickpeas zz' });
		expect(foodList().items.find((f) => f.name === 'chickpea zz')).toMatchObject({ recipes: 1, uses: 2 });
		foods.saveFood('garbanzo zz', {});
		renameText('food', 'chickpea zz', 'garbanzo zz');
		expect(all('SELECT food FROM recipe_ingredients WHERE food LIKE ?', 'chick%')).toEqual([]);
		expect(foods.foodRecord('chickpeas zz')).toBe(null);
	});

	it('lists foods a page at a time and searches all of them by any name', async () => {
		const { foods: foodList, FOODS_PER_PAGE } = await import('./organize');
		for (let n = 0; n < FOODS_PER_PAGE + 5; n++) foods.saveFood(`paged ${String(n).padStart(3, '0')}`, n === 104 ? { aliases: ['Zebra fruit'] } : {});
		const first = foodList({ q: 'PAGED' });
		expect([first.items.length, first.page, first.pages, first.items[0].name]).toEqual([FOODS_PER_PAGE, 1, 2, 'paged 000']);
		expect(foodList({ q: 'paged', page: 2 }).items.map((f) => f.name)).toEqual(['paged 100', 'paged 101', 'paged 102', 'paged 103', 'paged 104']);
		expect(foodList({ q: 'paged', page: 99 }).page).toBe(2);
		expect(foodList({ q: 'zebra' }).items.map((f) => f.name)).toEqual(['paged 104']);
		expect(foodList({ q: 'no such food', page: NaN })).toEqual({ page: 1, pages: 1, items: [] });
	});

	it('remembers a renamed built-in aisle for later guesses', () => {
		foods.renameLabel('Produce', 'Vegetables');
		expect(shopping.guessAisle('carrot')).toBe('Vegetables');
		expect(foods.builtinAisles()).toContain('Vegetables');
		foods.renameLabel('Vegetables', 'Greens');
		expect(shopping.guessAisle('carrot')).toBe('Greens');
		foods.deleteLabel('Greens');
		expect(shopping.guessAisle('carrot')).toBe('Produce');
	});

	it('keeps your own items when a recipe merged into them is removed', () => {
		const l = list();
		run('DELETE FROM shopping_items WHERE list_id = ?', l);
		const plain = uid();
		const two = uid();
		run('INSERT INTO shopping_items (id, list_id, position, food) VALUES (?,?,?,?)', plain, l, 0, 'tomato');
		run('INSERT INTO shopping_items (id, list_id, position, quantity, food) VALUES (?,?,?,?,?)', two, l, 1, 2, 'salt');
		const r = getRecipe('salad')!; // 2 tomatoes, salt to taste
		shopping.addRecipeToList(l, r.id, 1);
		shopping.removeRecipeFromList(l, r.id);
		expect(items(l).map((i) => [i.food, i.quantity])).toEqual([['tomato', null], ['salt', 2]]);
	});

	it('keeps a recipe share in step with a change of unit or food', () => {
		const l = list();
		run('DELETE FROM shopping_items WHERE list_id = ?', l);
		const r = saveRecipe({ name: 'Bread', ingredients: [{ quantity: 1, unit: 'kg', food: 'flour' }], steps: [] });
		shopping.addRecipeToList(l, r.id, 1);
		const it = items(l)[0];
		run("UPDATE shopping_items SET quantity = 1200, unit = 'g' WHERE id = ?", it.id); // 1 kg from the recipe + 200 g of your own
		shopping.reconcileSources(it.id, { food: 'flour', unit: 'kilogram' }, { food: 'flour', unit: 'g' });
		shopping.removeRecipeFromList(l, r.id);
		expect(items(l).map((i) => [i.food, i.quantity, i.unit])).toEqual([['flour', 200, 'g']]);
	});
});

describe('units the converter knows by another spelling', () => {
	it('keeps an edited line on its record after the abbreviation changed (#28)', async () => {
		const { ingredientsToText, textToIngredients } = await import('$lib/editor');
		const { id } = saveRecipe({ name: 'Dressing', ingredients: [{ quantity: 2, unit: 'tablespoon', food: 'vinegar' }], steps: [] });
		foods.saveUnit('tablespoon', { abbreviation: 'c. à s.' });
		try {
			const before = getRecipe(id)!.ingredients;
			const text = ingredientsToText(before).replace(/^2 /, '3 ');
			saveRecipe({ ...getRecipe(id)!, ingredients: textToIngredients(text, before) }, { id });
			const line = getRecipe(id)!.ingredients[0];
			expect([line.quantity, line.unit, line.food]).toEqual([3, 'tablespoon', 'vinegar']);
			expect(line.meta?.unitAbbreviation).toBe('c. à s.');
			expect(foods.canonUnit('tbsp')).toBe('tablespoon');
		} finally {
			foods.saveUnit('tablespoon', { abbreviation: 'tbsp' });
		}
	});

	it('converts a unit known only by an alias on the recipe page (#29)', () => {
		foods.saveUnit('custom gram', { aliases: 'g' });
		const meta = foods.metaFor('butter', 'custom gram');
		expect(meta?.physicalUnit).toBe('g');
		const line = { quantity: 500, unit: 'custom gram', food: 'butter', meta };
		expect(ingredientColumns(line, 1, 'us').amount).toBe('1 lb');
		foods.deleteUnitRecord('custom gram');
	});
});

describe('unit lookups that must not mix units up', () => {
	it('does not read a teaspoon as a tablespoon whose abbreviation is T', () => {
		foods.saveUnit('tablespoon', { abbreviation: 'T' });
		try {
			expect(foods.canonUnit('tbsp')).toBe('tablespoon');
			expect(foods.canonUnit('tsp')).toBe('teaspoon');
			const t = foods.unitRecords().find((u) => u.name === 'teaspoon')!;
			foods.deleteUnitRecord('teaspoon');
			expect(foods.unitRecord('tsp')?.name).not.toBe('tablespoon');
			foods.saveUnit('teaspoon', { ...t });
		} finally {
			foods.saveUnit('tablespoon', { abbreviation: 'tbsp' });
		}
	});

	it('keeps abbreviations case-sensitive whatever their final dot', () => {
		foods.saveUnit('cuillère à soupe', { abbreviation: 'c. à s.' });
		expect(foods.unitRecord('C. À S.')).toBe(null);
		expect(foods.canonUnit('c. à s.')).toBe('cuillère à soupe');
		foods.deleteUnitRecord('cuillère à soupe');
	});

	it('converts a stored alias spelling of a record named after its unit', () => {
		foods.saveUnit('ounce', { aliases: 'onza-x' });
		expect(foods.unitRecord('ounce')?.name).toBe('ounce');
		expect(foods.metaFor('flour', 'onza-x')?.physicalUnit).toBe('ounce');
		expect(foods.metaFor('flour', 'ounce')?.physicalUnit).toBeUndefined();
		foods.saveUnit('ounce', { aliases: '' });
	});
});
