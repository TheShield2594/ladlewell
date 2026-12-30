import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { createUser } = await import('./auth');
const { run } = await import('./db');
const recipes = await import('./recipes');
const shopping = await import('./shopping');
const pantry = await import('./pantry');
const foods = await import('./foods');
const { recipeEstimate } = await import('./costing');
const { batchesOf, subRecipesOf } = await import('./sub-recipes');
const { textToIngredients } = await import('$lib/editor');
const { addHousehold, setHouseholdPreferences, householdPreferences } = await import('./households');

const cook = createUser('cook@x.test', 'Cook', 'password1', true, 'home');
const save = (name: string, lines: string, more: object = {}, opts: object = {}) =>
	recipes.saveRecipe({ name, steps: [], ingredients: textToIngredients(lines), ...more }, { userId: cook, ...opts });
/** What a recipe puts on a new list: "food quantity unit", in order. */
function shop(id: string, opts: object = {}, scale = 1) {
	const list = shopping.createList('home', 'L');
	shopping.addRecipeToList(list, id, scale, opts);
	return shopping.listItems(list).sort((a, b) => a.position - b.position).map((i) => [i.food ?? i.note, i.quantity && Math.round(i.quantity * 1000) / 1000, i.unit].filter((x) => x != null).join(' '));
}

const pesto = save('Pesto', '100 g basil\n50 g pine nuts', { yieldText: 'Makes 2 cups (480 ml)', servings: 8 });
const pasta = save('Pasta al pesto', '400 g pasta\n1 cup [[Pesto]]', { servings: 4 });

describe('how much of a recipe a line uses', () => {
	const of = (line: string, yieldText: string | null, servings: number | null = null) => batchesOf(textToIngredients(line)[0], { yieldText, servings });
	it.each([
		['1 cup pesto', 'Makes 2 cups', 0.5], ['120 ml pesto', '2 cups (480 ml)', 0.25], ['300 g dough', 'about 1.2 kg', 0.25], ['1 cup sauce', '1 1/2 cups', 2 / 3],
		['2 jars jam', '4 jars', 0.5], ['2 tortillas', '12 tortillas', 1 / 6], ['3 flour tortillas', '12 tortillas', 0.25], ['1/2 batch pesto', null, 0.5], ['2 batches pesto', null, 2],
		['1/2 recipe pie dough', '1 pie', 0.5], ['250 ml stock', '1,5 l', 1 / 6]
	])('%s of a recipe for “%s”', (line, y, share) => {
		const r = of(line, y);
		expect(r.from).toBe('yield');
		expect(r.share).toBeCloseTo(share, 2);
	});
	it('counts servings against the servings', () => expect(of('2 portions rice', null, 4)).toEqual({ share: 0.5, from: 'yield' }));
	it.each([['1 cup pesto', '1 jar'], ['1 cup pesto', null], ['pesto', '2 cups'], ['100 g pesto', '2 cups'], ['2 pestos', '4']])('takes a whole batch when it can’t tell: %s of “%s”', (line, y) => {
		expect(of(line, y)).toEqual({ share: 1, from: 'batch' });
	});
});

describe('a recipe made with another', () => {
	it('shops for what goes in it, as much as is used', () => {
		expect(shop(pasta.id)).toEqual(['pasta 400 g', 'basil 50 g', 'pine nuts 25 g']);
		expect(shop(pasta.id, {}, 2)).toEqual(['pasta 800 g', 'basil 100 g', 'pine nuts 50 g']);
	});
	it('can be bought ready-made', () => expect(shop(pasta.id, { readyMade: [pesto.id] })).toEqual(['pasta 400 g', 'Pesto 1 cup']));
	it('comes back off the list whole', () => {
		const list = shopping.createList('home', 'Back');
		shopping.addRecipeToList(list, pesto.id);
		shopping.addRecipeToList(list, pasta.id);
		expect(shopping.listItems(list).find((i) => i.food === 'basil')?.quantity).toBe(150);
		shopping.removeRecipeFromList(list, pasta.id);
		expect(shopping.listItems(list).map((i) => [i.food, i.quantity]).sort()).toEqual([['basil', 100], ['pine nuts', 50]]);
	});
	it('uses what a person said over the yield, and keeps it through edits', () => {
		const r = recipes.getRecipe(pasta.id)!;
		recipes.saveRecipe({ ...r, ingredients: r.ingredients.map((i) => (i.refSlug ? { ...i, refShare: 1 } : i)) }, { id: r.id, userId: cook });
		expect(shop(pasta.id)).toContain('basil 100 g');
		const again = recipes.getRecipe(pasta.id)!;
		// Twice the amount in the text editor is twice as much of it.
		recipes.saveRecipe({ ...again, ingredients: textToIngredients('400 g pasta\n2 cups [[Pesto]]', again.ingredients) }, { id: r.id, userId: cook });
		expect(recipes.getRecipe(pasta.id)!.ingredients[1].refShare).toBe(2);
		recipes.saveRecipe(r, { id: r.id, userId: cook });
		expect(recipes.getRecipe(pasta.id)!.ingredients[1].refShare).toBeUndefined();
	});
	it('needn’t be made when the pantry has it, or only as much as it lacks', () => {
		const id = pantry.addPantryItem('home', { food: 'pesto', quantity: 0.5, unit: 'cup' });
		expect(shop(pasta.id, { skipPantry: true })).toEqual(['pasta 400 g', 'basil 25 g', 'pine nuts 12.5 g']);
		pantry.updatePantryItem('home', id, { food: 'pesto', quantity: 3, unit: 'cup' });
		expect(shop(pasta.id, { skipPantry: true })).toEqual(['pasta 400 g']);
		pantry.removePantryItem('home', id);
	});
	it('costs and feeds what goes in it', () => {
		foods.saveFood('basil', { price: { amount: 2, quantity: 100, unit: 'g' }, per100g: { calories: 20 } });
		foods.saveFood('pine nuts', { price: { amount: 5, quantity: 100, unit: 'g' }, per100g: { calories: 600 } });
		foods.saveFood('pasta', { price: { amount: 1, quantity: 400, unit: 'g' }, per100g: { calories: 350 } });
		const e = recipeEstimate(recipes.getRecipe(pasta.id)!);
		expect([e.lines, e.cost!.covered]).toEqual([3, 3]);
		expect(e.cost!.total).toBeCloseTo(1 + 1 + 1.25);
		expect(e.nutrition!.values.calories).toBeCloseTo((1400 + 10 + 150) / 4);
	});
});

describe('recipes in recipes', () => {
	it('goes as deep as they do, and stops at a loop', () => {
		const a = save('Base', '1 kg flour', { yieldText: '10 cups' });
		const b = save('Middle', '5 cups [[Base]]\n1 egg', { yieldText: '2 l' });
		const c = save('Top', '1 l [[Middle]]');
		expect(shop(c.id)).toEqual(['flour 0.25 kg', 'egg 0.5']);
		expect(subRecipesOf([{ id: c.id, scale: 2 }], 'home').map((s) => [s.name, s.share])).toEqual([['Middle', 1], ['Base', 0.5]]);
		save('Base', '1 kg flour\n1 cup [[Top]]', { yieldText: '10 cups' }, { id: a.id });
		expect(shop(c.id)).toEqual(['flour 0.25 kg', 'Top 0.25 cup', 'egg 0.5']);
		expect(recipeEstimate(recipes.getRecipe(c.id)!).lines).toBe(3);
		expect(b.id).toBeTruthy();
	});
	it('ends for links that multiply', () => {
		save('N0', '1 g salt');
		for (let i = 1; i <= 24; i++) save(`N${i}`, `[[N${i - 1}]]\n[[N${i - 1}]]`);
		expect(recipeEstimate(recipes.getRecipe('n24')!).lines).toBeLessThan(5000);
	});
	it('stays one item in the trash, without ingredients, or out of sight', () => {
		const empty = save('Shop sauce', '');
		const dish = save('Dish', '1 cup [[Shop sauce]]');
		expect(shop(dish.id)).toEqual(['Shop sauce 1 cup']);
		expect(empty.id).toBeTruthy();
		recipes.trashRecipe(pesto.id, cook);
		expect(shop(pasta.id)).toEqual(['pasta 400 g', 'Pesto 1 cup']);
		recipes.restoreRecipe(pesto.id);
		expect(shop(pasta.id)).toHaveLength(3);
		const away = addHousehold('Away');
		setHouseholdPreferences(away, { ...householdPreferences(away), separateLibrary: true });
		const list = shopping.createList(away, 'Theirs');
		shopping.addRecipeToList(list, pasta.id);
		expect(shopping.listItems(list)).toEqual([]);
		run('UPDATE recipes SET household_id = ? WHERE id = ?', away, pasta.id);
		shopping.addRecipeToList(list, pasta.id);
		expect(shopping.listItems(list).map((i) => i.food)).toEqual(['pasta', 'Pesto']);
	});
});
