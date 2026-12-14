import { describe, expect, it } from 'vitest';
import { NO_FACTS, estimate, formatMoney, formatNutrient, gramsOf, lineCost, lineNutrition, positive, type FoodFacts } from './costing';

const facts = (f: Partial<FoodFacts>): FoodFacts => ({ ...NO_FACTS, ...f });

describe('gramsOf', () => {
	it('reads weights, volumes (by density) and pieces', () => {
		expect(gramsOf(1, 'kg', NO_FACTS)).toBe(1000);
		expect(gramsOf(2, 'oz', NO_FACTS)).toBeCloseTo(56.7, 1);
		expect(gramsOf(100, 'ml', NO_FACTS)).toBe(100);
		expect(gramsOf(1, 'cup', facts({ gramsPerMl: 0.53 }))).toBeCloseTo(125.4, 1);
		expect(gramsOf(3, null, facts({ gramsEach: 50 }))).toBe(150);
		expect(gramsOf(3, '', NO_FACTS)).toBeNull();
		expect(gramsOf(2, 'clove', facts({ gramsEach: 5 }))).toBeNull();
	});
});

describe('lineCost', () => {
	const flour = facts({ price: { amount: 2, quantity: 1, unit: 'kg' } });
	it('converts within weights or volumes', () => {
		expect(lineCost(250, 'g', flour)).toBeCloseTo(0.5);
		expect(lineCost(1, 'lb', flour)).toBeCloseTo(0.907, 3);
		expect(lineCost(500, 'ml', facts({ price: { amount: 1.2, quantity: 1, unit: 'l' } }))).toBeCloseTo(0.6);
	});
	it('prices pieces, and the same unit whatever it is', () => {
		const eggs = facts({ price: { amount: 3.6, quantity: 12, unit: null } });
		expect(lineCost(2, null, eggs)).toBeCloseTo(0.6);
		expect(lineCost(1, 'can', facts({ price: { amount: 0.9, quantity: 1, unit: 'can' } }))).toBeCloseTo(0.9);
	});
	it('goes through grams between pieces, weights and volumes', () => {
		// Eggs priced per dozen, a recipe that weighs them
		expect(lineCost(100, 'g', facts({ price: { amount: 3.6, quantity: 12, unit: null }, gramsEach: 50 }))).toBeCloseTo(0.6);
		// Flour bought by weight, measured in cups
		expect(lineCost(1, 'cup', { ...flour, gramsPerMl: 0.53 })).toBeCloseTo(0.25, 2);
	});
	it('gives up when it can’t tell', () => {
		expect(lineCost(2, null, flour)).toBeNull();
		expect(lineCost(2, 'clove', flour)).toBeNull();
		expect(lineCost(2, 'g', NO_FACTS)).toBeNull();
	});
});

describe('estimate', () => {
	const butter = facts({ price: { amount: 4, quantity: 250, unit: 'g' }, per100g: { calories: 717, fat: 81, sodium: 11 } });
	const flour = facts({ price: { amount: 2, quantity: 1, unit: 'kg' }, per100g: { calories: 364, protein: 10, carbohydrate: 76 } });
	it('adds up the lines it can and says how many', () => {
		const e = estimate(
			[
				{ quantity: 100, unit: 'g', facts: butter },
				{ quantity: 200, unit: 'g', facts: flour },
				{ quantity: null, unit: null, facts: flour },
				{ quantity: 1, unit: 'tsp', facts: NO_FACTS }
			],
			4
		);
		expect(e.lines).toBe(4);
		expect(e.cost).toMatchObject({ covered: 2 });
		expect(e.cost!.total).toBeCloseTo(2);
		expect(e.cost!.perServing).toBeCloseTo(0.5);
		expect(e.nutrition).toMatchObject({ covered: 2, perServing: true });
		expect(e.nutrition!.values.calories).toBeCloseTo((717 + 728) / 4);
		expect(e.nutrition!.values.protein).toBeCloseTo(5);
	});
	it('is for the whole recipe without servings, and empty without data', () => {
		const e = estimate([{ quantity: 100, unit: 'g', facts: butter }], null);
		expect(e.cost!.perServing).toBeNull();
		expect(e.nutrition!.perServing).toBe(false);
		expect(e.nutrition!.values.calories).toBeCloseTo(717);
		expect(estimate([{ quantity: 1, unit: 'g', facts: NO_FACTS }], 2)).toMatchObject({ cost: null, nutrition: null });
	});
	it('reads amounts for display', () => {
		expect(lineNutrition(50, 'g', butter)).toMatchObject({ fat: 40.5 });
		expect(formatNutrient('calories', 412.6)).toBe('413 kcal');
		expect(formatNutrient('protein', 4.26)).toBe('4.3 g');
		expect(formatNutrient('sodium', 3.4)).toBe('3 mg');
		expect(formatMoney(1.5, 'USD', 'en-US')).toBe('$1.50');
		expect(formatMoney(1.5, 'nope', 'en-US')).toBe('1.50 nope');
		expect(positive('1,5')).toBe(1.5);
		expect([positive(''), positive('-1'), positive('x')]).toEqual([null, null, null]);
	});
});
