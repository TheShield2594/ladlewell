import { describe, expect, it } from 'vitest';
import { convertAmount, ingredientColumns } from './format';

describe('convertAmount', () => {
	it('turns cups and pounds into metric, leaving spoons alone', () => {
		expect(convertAmount(2, 'cups', 'metric')).toEqual({ quantity: 475, unit: 'ml' });
		expect(convertAmount(1, 'lb', 'metric')).toEqual({ quantity: 455, unit: 'g' });
		expect(convertAmount(3, 'lb', 'metric')).toEqual({ quantity: 1.35, unit: 'kg' });
		expect(convertAmount(2, 'tbsp', 'metric')).toEqual({ quantity: 2, unit: 'tbsp' });
	});
	it('turns grams and millilitres into US units', () => {
		expect(convertAmount(250, 'ml', 'us')).toEqual({ quantity: 1, unit: 'cup' });
		expect(convertAmount(15, 'ml', 'us')).toEqual({ quantity: 1, unit: 'tbsp' });
		expect(convertAmount(500, 'g', 'us')).toEqual({ quantity: 1, unit: 'lb' });
		expect(convertAmount(100, 'grams', 'us')).toEqual({ quantity: 3.5, unit: 'oz' });
	});
	it('leaves unknown units and the original system untouched', () => {
		expect(convertAmount(2, 'cloves', 'metric')).toEqual({ quantity: 2, unit: 'cloves' });
		expect(convertAmount(2, 'cup', 'original')).toEqual({ quantity: 2, unit: 'cup' });
	});
	it('feeds the ingredient columns', () => {
		expect(ingredientColumns({ quantity: 1, unit: 'cup', food: 'milk' }, 2, 'metric')).toEqual({ what: 'milk', amount: '475 ml' });
	});
});
