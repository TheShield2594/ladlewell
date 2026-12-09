import { describe, expect, it } from 'vitest';
import { ingredientsToText, textToIngredients } from './editor';

describe('sub-recipe lines', () => {
	it('reads [[Recipe]] as a link and writes it back', () => {
		const list = textToIngredients('1 batch [[Pizza dough]]\n2 tbsp olive oil');
		expect(list[0]).toMatchObject({ quantity: 1, food: 'Pizza dough', refName: 'Pizza dough' });
		expect(list[1].refName).toBeUndefined();
		expect(ingredientsToText(list)).toBe('1 batch [[Pizza dough]]\n2 tbsp olive oil');
	});
});
