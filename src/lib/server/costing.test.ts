import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const foods = await import('./foods');
const { recipeEstimate } = await import('./costing');
const { fromUsda } = await import('./nutrition-lookup');

const cook = auth.createUser('cost@x.test', 'Cook', 'password1');

describe('food records: price and nutrition', () => {
	it('saves, reads back and clears them', () => {
		foods.saveFood('butter', { price: { amount: '4', quantity: '250', unit: 'g' }, per100g: { calories: '717', fat: '81', protein: '', bogus: '3' }, gramsEach: '', gramsPerMl: '0.91' });
		expect(foods.foodRecord('butter')).toMatchObject({ price: { amount: 4, quantity: 250, unit: 'g' }, per100g: { calories: 717, fat: 81 }, gramsEach: null, gramsPerMl: 0.91 });
		expect(foods.foodRecord('butter')!.per100g).not.toHaveProperty('bogus');
		// Other edits keep them
		foods.saveFood('butter', { plural: 'butters' });
		expect(foods.foodRecord('butter')!.price).not.toBeNull();
		foods.saveFood('butter', { price: { amount: '' }, per100g: {} });
		expect(foods.foodRecord('butter')).toMatchObject({ price: null, per100g: null });
	});
	it('reads a price with no quantity as one, and no unit as per piece', () => {
		expect(foods.readPrice({ amount: '0.30', quantity: '', unit: ' ' })).toEqual({ amount: 0.3, quantity: 1, unit: null });
		expect(foods.readPrice('not json')).toBeNull();
	});
});

describe('recipeEstimate', () => {
	it('works out a saved recipe from its foods, through unit records', () => {
		foods.saveFood('flour', { price: { amount: 2, quantity: 1, unit: 'kg' }, per100g: { calories: 364, protein: 10 } });
		foods.saveFood('egg', { plural: 'eggs', price: { amount: 3.6, quantity: 12, unit: '' }, per100g: { calories: 143, protein: 12.6 }, gramsEach: 50 });
		foods.saveUnit('Gramm', { aliases: 'g' });
		recipes.saveRecipe(
			{
				name: 'Pancakes', servings: 2, steps: [],
				ingredients: [
					{ quantity: 200, unit: 'Gramm', food: 'flour' },
					{ quantity: 2, unit: null, food: 'eggs' },
					{ quantity: 1, unit: 'pinch', food: 'salt' },
					{ originalText: 'butter for the pan' }
				]
			},
			{ userId: cook }
		);
		const e = recipeEstimate(recipes.getRecipe('pancakes')!);
		// The text-only line counts too, uncovered
		expect(e.lines).toBe(4);
		expect(e.cost!.covered).toBe(2);
		expect(e.cost!.total).toBeCloseTo(0.4 + 0.6);
		expect(e.cost!.perServing).toBeCloseTo(0.5);
		expect(e.nutrition!.values.calories).toBeCloseTo((728 + 143) / 2);
	});
	it('reads a price in a unit record’s own spelling', () => {
		foods.saveFood('sugar', { price: { amount: 2, quantity: 1000, unit: 'Gramm' } });
		const { slug } = recipes.saveRecipe({ name: 'Syrup', servings: 1, steps: [], ingredients: [{ quantity: 500, unit: 'g', food: 'sugar' }] }, { userId: cook });
		const e = recipeEstimate(recipes.getRecipe(slug)!);
		expect(e.cost!.total).toBeCloseTo(1);
	});
});

describe('USDA results', () => {
	it('reads nutrients per 100 g and the weight of one piece', () => {
		const m = fromUsda({
			description: 'Egg, whole, raw, fresh',
			foodNutrients: [
				{ nutrientNumber: '268', unitName: 'kJ', value: 599 },
				{ nutrientNumber: '208', unitName: 'KCAL', value: 143 },
				{ nutrientNumber: '203', unitName: 'G', value: 12.56 },
				{ nutrientNumber: '307', unitName: 'MG', value: 142 }
			],
			foodMeasures: [{ disseminationText: '1 cup', gramWeight: 243 }, { disseminationText: '1 large', gramWeight: 50 }]
		});
		expect(m).toEqual({ description: 'Egg, whole, raw, fresh', per100g: { calories: 143, protein: 12.6, sodium: 142 }, gramsEach: 50 });
		expect(fromUsda({ description: 'Nothing', foodNutrients: [] })).toBeNull();
		// Foundation foods: energy from Atwater factors
		expect(fromUsda({ foodNutrients: [{ nutrientNumber: '958', unitName: 'kcal', value: 52 }] })!.per100g).toEqual({ calories: 52 });
	});
});
