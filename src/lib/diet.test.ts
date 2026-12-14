import { describe, expect, it } from 'vitest';
import { combineProfiles, dietsWithin, guessFood } from './diet';

const g = (n: string) => guessFood(n);

describe('guessFood', () => {
	it('finds allergens in common ingredient names', () => {
		expect(g('all-purpose flour').allergens).toEqual(['gluten']);
		expect(g('unsalted butter')).toEqual({ allergens: ['milk'], diet: 'vegetarian' });
		expect(g('eggs')).toEqual({ allergens: ['eggs'], diet: 'vegetarian' });
		expect(g('soy sauce').allergens).toEqual(['gluten', 'soy']);
		expect(g('tahini').allergens).toEqual(['sesame']);
		expect(g('toasted walnuts').allergens).toEqual(['nuts']);
		expect(g('peanut butter')).toEqual({ allergens: ['peanuts'], diet: 'vegan' });
		expect(g('dry white wine').allergens).toEqual(['sulphites']);
		expect(g('Dijon mustard').allergens).toEqual(['mustard']);
	});

	it('tells meat, fish and plant foods apart', () => {
		expect(g('chicken breast').diet).toBe('meat');
		expect(g('chicken stock').diet).toBe('meat');
		expect(g('vegetable stock').diet).toBe('vegan');
		expect(g('salmon fillet')).toEqual({ allergens: ['fish'], diet: 'pescatarian' });
		expect(g('king prawns')).toEqual({ allergens: ['crustaceans'], diet: 'pescatarian' });
		expect(g('honey').diet).toBe('vegetarian');
		expect(g('olive oil')).toEqual({ allergens: [], diet: 'vegan' });
	});

	it('doesn’t mistake plant milks or eggplant', () => {
		expect(g('coconut milk')).toEqual({ allergens: [], diet: 'vegan' });
		expect(g('almond milk')).toEqual({ allergens: ['nuts'], diet: 'vegan' });
		expect(g('eggplant')).toEqual({ allergens: [], diet: 'vegan' });
		expect(g('buttermilk').allergens).toEqual(['milk']);
	});
});

describe('combineProfiles', () => {
	it('takes every allergen and the least restrictive diet', () => {
		expect(combineProfiles([g('flour'), g('butter'), g('sugar')])).toEqual({ allergens: ['gluten', 'milk'], diet: 'vegetarian' });
		expect(combineProfiles([g('rice'), g('tofu')])).toEqual({ allergens: ['soy'], diet: 'vegan' });
		expect(combineProfiles([g('rice'), g('bacon'), g('prawns')]).diet).toBe('meat');
		expect(combineProfiles([])).toEqual({ allergens: [], diet: 'vegan' });
	});

	it('widens a diet to the stricter ones it includes', () => {
		expect(dietsWithin('vegetarian')).toEqual(['vegan', 'vegetarian']);
		expect(dietsWithin('vegan')).toEqual(['vegan']);
	});
});
