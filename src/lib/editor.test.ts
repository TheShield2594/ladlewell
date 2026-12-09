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

describe('relink', () => {
	it('keeps step links pointing at the same ingredient after lines move', async () => {
		const { relink, textToIngredients } = await import('./editor');
		const before = textToIngredients('2 eggs\n100 g flour\n1 cup milk');
		const after = textToIngredients('1 cup milk\n2 eggs\n120 g flour\n1 pinch salt');
		const steps = [{ text: 'Mix.', ingredients: [0, 1] }, { text: 'Bake.' }];
		const out = relink([{ text: 'Mix.' }, { text: 'Bake.' }], steps, before, after);
		expect(out[0].ingredients).toEqual([1, 2]); // eggs by line, flour by food
		expect(out[1].ingredients).toBeUndefined();
	});
});
