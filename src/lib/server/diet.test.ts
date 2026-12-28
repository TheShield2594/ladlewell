import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const foods = await import('./foods');
const { all, run } = await import('./db');
const { renameText } = await import('./organize');
const { SEED_LANGUAGES, seedDefaults } = await import('./seed');
const { recognised } = await import('$lib/diet');

const cook = auth.createUser('cook@x.test', 'Cook', 'password1');
const save = (name: string, lines: [string | null, string][]) =>
	recipes.saveRecipe({ name, ingredients: lines.map(([food, originalText]) => ({ food, originalText })), steps: [] }, { userId: cook });
const names = (q: Parameters<typeof recipes.listRecipes>[1]) => recipes.listRecipes(cook, { ...q, sort: 'name' }).items.map((r) => r.name);

describe('recipe allergens and diets', () => {
	save('Scones', [['flour', '350g flour'], ['butter', '85g butter'], ['milk', '150ml milk']]);
	save('Dal', [['red lentils', '200g red lentils'], ['coconut milk', '1 can coconut milk'], [null, 'salt to taste']]);
	save('Carbonara', [['spaghetti', '200g spaghetti'], ['guanciale', '100g guanciale'], ['eggs', '2 eggs'], ['pecorino', 'pecorino']]);
	save('Prawn rice', [['rice', 'rice'], ['prawns', '200g prawns'], [null, '1 tbsp sesame oil']]);

	it('stores what the ingredients add up to', () => {
		const scones = recipes.getRecipe('scones')!;
		expect(scones).toMatchObject({ allergens: ['gluten', 'milk'], diet: 'vegetarian' });
		expect(recipes.getRecipe('dal')).toMatchObject({ allergens: [], diet: 'vegan' });
		expect(recipes.getRecipe('carbonara')).toMatchObject({ allergens: ['gluten', 'eggs', 'milk'], diet: 'meat' });
		// A line without a parsed food is read from its text.
		expect(recipes.getRecipe('prawn-rice')).toMatchObject({ allergens: ['crustaceans', 'sesame'], diet: 'pescatarian' });
	});

	it('filters the library by diet and by allergens to leave out', () => {
		expect(names({ diet: 'vegetarian' })).toEqual(['Dal', 'Scones']);
		expect(names({ diet: 'vegan' })).toEqual(['Dal']);
		expect(names({ diet: 'pescatarian' })).toEqual(['Dal', 'Prawn rice', 'Scones']);
		expect(names({ without: ['milk'] })).toEqual(['Dal', 'Prawn rice']);
		expect(names({ without: ['gluten', 'sesame'] })).toEqual(['Dal']);
		expect(names({ without: ['not-an-allergen'] })).toHaveLength(4);
	});

	it('follows a food record that says otherwise, and the name again when it’s cleared', () => {
		foods.saveFood('red lentils', { allergens: ['celery'], diet: 'vegetarian' });
		expect(recipes.getRecipe('dal')).toMatchObject({ allergens: ['celery'], diet: 'vegetarian' });
		expect(names({ diet: 'vegan' })).toEqual([]);
		foods.saveFood('red lentils', { allergens: null, diet: null });
		expect(recipes.getRecipe('dal')).toMatchObject({ allergens: [], diet: 'vegan' });
	});

	it('fills in recipes stored before the columns existed', () => {
		run("UPDATE recipes SET allergens = '[]', diet = NULL");
		foods.invalidate();
		expect(names({ without: ['milk'] })).toEqual(['Dal', 'Prawn rice']);
	});
});

describe('a change to one food', () => {
	const mark = () => run("UPDATE recipes SET allergens = '[\"lupin\"]'");
	/** The recipes worked out again since `mark`. */
	const refreshed = () => { names({}); return all<{ name: string }>("SELECT name FROM recipes WHERE allergens != '[\"lupin\"]' ORDER BY name").map((r) => r.name); };

	it('reaches the recipes that use it under any of its names, and the ones that use those', () => {
		const base = recipes.saveRecipe({ name: 'Quux base', ingredients: [{ food: 'Quuxes' }], steps: [] }, { userId: cook });
		recipes.saveRecipe({ name: 'Quux tart', ingredients: [{ food: 'Quux base', refSlug: base.slug }], steps: [] }, { userId: cook });
		save('Quux line', [[null, 'quux']]);
		mark();
		foods.saveFood('quux', { plural: 'quuxes', allergens: ['milk'] });
		expect(refreshed()).toEqual(['Quux base', 'Quux line', 'Quux tart']);
		expect(recipes.getRecipe('quux-tart')!.allergens).toEqual(['milk']);
		mark();
		foods.saveFood('quux', { plural: '' });
		expect(refreshed()).toEqual(['Quux base', 'Quux line', 'Quux tart']);
		expect(recipes.getRecipe('quux-base')!.unknownFoods!.allergens).toEqual(['Quuxes']);
		mark();
		foods.deleteFoodRecord('quux');
		expect(refreshed()).toEqual(['Quux line']);
	});

	it('works nothing out again for an aisle, and everything for a unit', () => {
		mark();
		foods.saveFood('butter', { label: 'Fridge', substitutes: ['margarine'] });
		foods.saveFood('butter', { label: 'Dairy', onHand: true });
		foods.renameLabel('Dairy', 'Cold');
		// Its first record is new, so its one recipe is read again; the aisle after that changes nothing.
		expect(refreshed()).toEqual(['Scones']);
		foods.saveUnit('pat', {});
		expect(refreshed().length).toBeGreaterThan(5);
	});

	afterAll(() => run("DELETE FROM recipes WHERE slug LIKE 'quux%'"));
});

describe('sub-recipes', () => {
	it('bring their allergens and diet into the recipes that use them, and changes reach the parent', () => {
		const sauce = recipes.saveRecipe({ name: 'Plain sauce', ingredients: [{ food: 'olive oil', originalText: 'olive oil' }], steps: [] }, { userId: cook });
		save('Sauced greens', [['spinach', '200g spinach']]);
		const parent = recipes.getRecipe('sauced-greens')!;
		recipes.saveRecipe({ name: 'Sauced greens', ingredients: [{ food: 'spinach', originalText: '200g spinach' }, { food: 'Plain sauce', refSlug: sauce.slug }], steps: [] }, { userId: cook, id: parent.id });
		expect(recipes.getRecipe('sauced-greens')).toMatchObject({ allergens: [], diet: 'vegan' });
		recipes.saveRecipe({ name: 'Plain sauce', ingredients: [{ food: 'butter', originalText: 'butter' }], steps: [] }, { userId: cook, id: sauce.id });
		expect(recipes.getRecipe('sauced-greens')).toMatchObject({ allergens: ['milk'], diet: 'vegetarian' });
	});
});

describe('foods nobody has vouched for', () => {
	const found = (q: Parameters<typeof recipes.listRecipes>[1], name: string) => names(q).includes(name);

	it('reads names in the languages it knows', () => {
		save('Erdnusssuppe', [['Erdnüsse', '200 g Erdnüsse'], ['Schweinefleisch', '100 g Schweinefleisch']]);
		expect(recipes.getRecipe('erdnusssuppe')).toMatchObject({ allergens: ['peanuts'], diet: 'meat', unknownFoods: { allergens: [], diet: [] } });
		expect(found({ without: ['peanuts'] }, 'Erdnusssuppe')).toBe(false);
	});

	it('keep a recipe out of the filters until a record says what they contain', () => {
		save('Mystery stew', [['potatoes', '1 kg potatoes'], ['арахис', '100 г арахис']]);
		expect(recipes.getRecipe('mystery-stew')!.unknownFoods).toEqual({ allergens: ['арахис'], diet: ['арахис'] });
		expect(found({ diet: 'vegan' }, 'Mystery stew')).toBe(false);
		expect(found({ without: ['milk'] }, 'Mystery stew')).toBe(false);
		expect(found({}, 'Mystery stew')).toBe(true);
		foods.saveFood('арахис', { allergens: ['peanuts'] });
		expect(found({ without: ['milk'] }, 'Mystery stew')).toBe(true);
		expect(found({ without: ['peanuts'] }, 'Mystery stew')).toBe(false);
		expect(found({ diet: 'vegan' }, 'Mystery stew')).toBe(false);
		foods.saveFood('арахис', { diet: 'vegan' });
		expect(found({ diet: 'vegan' }, 'Mystery stew')).toBe(true);
	});

	it('take one name they’re known by as enough', () => {
		save('Slaw', [['jordnötter', 'jordnötter']]);
		foods.saveFood('jordnötter', { aliases: ['peanuts'] });
		expect(recipes.getRecipe('slaw')).toMatchObject({ allergens: ['peanuts'], unknownFoods: { allergens: [], diet: [] } });
	});

	it('reach the recipes that use a recipe, and an empty one isn’t vegan', () => {
		const dip = recipes.saveRecipe({ name: 'Dip', ingredients: [{ food: 'zorblax' }], steps: [] }, { userId: cook });
		const empty = recipes.saveRecipe({ name: 'Blank', ingredients: [], steps: [] }, { userId: cook });
		recipes.saveRecipe({ name: 'Platter', ingredients: [{ food: 'carrots' }, { food: 'Dip', refSlug: dip.slug }, { food: 'Blank', refSlug: empty.slug }], steps: [] }, { userId: cook });
		expect(recipes.getRecipe('platter')!.unknownFoods!.diet.sort()).toEqual(['Blank', 'zorblax']);
		expect(recipes.getRecipe('blank')!.unknownFoods).toBeNull();
		expect(found({ diet: 'vegan' }, 'Blank')).toBe(false);
	});

	it('don’t include a recipe used twice, directly and through another', () => {
		const base = recipes.saveRecipe({ name: 'Rice base', ingredients: [{ food: 'rice' }], steps: [] }, { userId: cook });
		const mix = recipes.saveRecipe({ name: 'Second zorb', ingredients: [{ food: 'Rice base', refSlug: base.slug }], steps: [] }, { userId: cook });
		recipes.saveRecipe({ name: 'Big platter', ingredients: [{ food: 'Rice base', refSlug: base.slug }, { food: 'Second zorb', refSlug: mix.slug }], steps: [] }, { userId: cook });
		expect(recipes.getRecipe('big-platter')!.unknownFoods).toEqual({ allergens: [], diet: [] });
		expect(found({ diet: 'vegan' }, 'Big platter')).toBe(true);
	});

	it('include a linked recipe with nothing in it, even when its name sounds like a food', () => {
		const empty = recipes.saveRecipe({ name: 'Tomato sauce', ingredients: [], steps: [] }, { userId: cook });
		recipes.saveRecipe({ name: 'Saucy rice', ingredients: [{ food: 'rice' }, { food: 'Tomato sauce', refSlug: empty.slug }], steps: [] }, { userId: cook });
		expect(recipes.getRecipe('saucy-rice')!.unknownFoods).toEqual({ allergens: ['Tomato sauce'], diet: ['Tomato sauce'] });
		expect(found({ diet: 'vegan' }, 'Saucy rice')).toBe(false);
	});

	it('are read again when a food without a record is renamed', () => {
		save('Thickened soup', [['starch', '1 tbsp starch'], ['water', 'water']]);
		expect(found({ without: ['gluten'] }, 'Thickened soup')).toBe(true);
		renameText('food', 'starch', 'wheat flour');
		expect(found({ without: ['gluten'] }, 'Thickened soup')).toBe(false);
	});

	it('don’t include any starter food', () => {
		for (const lang of SEED_LANGUAGES) seedDefaults(lang);
		expect(all<{ name: string }>('SELECT name FROM foods').map((f) => f.name).filter((n) => !recognised(n) && !['арахис', 'jordnötter', 'red lentils'].includes(n))).toEqual([]);
	});
});
