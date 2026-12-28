import { describe, expect, it } from 'vitest';
import { parseIngredient } from './parse';
import { ingredientsToText, textToIngredients } from './editor';

const read = (line: string) => {
	const { quantity = null, unit = null, food = null, note = null } = parseIngredient(line);
	return [quantity, unit, food, note];
};

describe('ingredient amounts', () => {
	it.each<[string, (string | number | null)[]]>([
		['1-1/2 cups flour', [1.5, 'cups', 'flour', null]],
		['1 - 1/2 cups flour', [1.5, 'cups', 'flour', null]],
		['1-½ cups flour', [1.5, 'cups', 'flour', null]],
		['1½ cups flour', [1.5, 'cups', 'flour', null]],
		['1 .5 cups flour', [1.5, 'cups', 'flour', null]],
		['1,000 g flour', [1000, 'g', 'flour', null]],
		['1,250.5 g flour', [1250.5, 'g', 'flour', null]],
		['1,5 kg flour', [1.5, 'kg', 'flour', null]],
		['0,125 l milk', [0.125, 'l', 'milk', null]],
		['1 cup (240 ml) milk', [1, 'cup', 'milk', '240 ml']],
		['1 cup(240 ml) milk, warm', [1, 'cup', 'milk', '240 ml, warm']],
		['200g/7oz flour', [200, 'g', 'flour', '7oz']],
		['450g / 1lb 2oz flour, sifted', [450, 'g', 'flour', '1lb 2oz, sifted']],
		['1⁄2 cup oil', [0.5, 'cup', 'oil', null]],
		['1 1⁄2 cup oil', [1.5, 'cup', 'oil', null]],
		['2 x 400g tins chopped tomatoes', [2, 'tins', 'chopped tomatoes', '400g']],
		['2 × 400 g cans beans', [2, 'cans', 'beans', '400 g']],
		['100 g butter (softened, cubed)', [100, 'g', 'butter', 'softened, cubed']],
		['100 g butter (softened, cubed), plus extra', [100, 'g', 'butter', 'plus extra, softened, cubed']],
		['1 onion (large, chopped', [1, null, 'onion (large', 'chopped']],
		['2 lbs. beef', [2, 'lb', 'beef', null]],
		['2 EL Olivenöl', [2, 'EL', 'Olivenöl', null]],
		['1 TL Salz', [1, 'TL', 'Salz', null]],
		['1 cup of milk', [1, 'cup', 'milk', null]]
	])('%s', (line, expected) => expect(read(line)).toEqual(expected));

	it('keeps the whole of a range in the note', () => {
		expect(read('2-3 cloves garlic, crushed')).toEqual([2, 'cloves', 'garlic', '2-3 cloves, crushed']);
		expect(read('1/2–3/4 cup sugar')).toEqual([0.5, 'cup', 'sugar', '1/2–3/4 cup']);
		expect(read('2 to 3 eggs')).toEqual([2, null, 'eggs', '2 to 3']);
	});

	it('does not read a percentage as an amount', () => {
		expect(read('2% milk')).toEqual([null, null, null, '2% milk']);
		expect(read('70 % dark chocolate')).toEqual([null, null, null, '70 % dark chocolate']);
		expect(read('1.5% milk')).toEqual([null, null, null, '1.5% milk']);
		expect(read('0,5 % milk')).toEqual([null, null, null, '0,5 % milk']);
		expect(read('1 cup 1.5% milk')).toEqual([1, 'cup', '1.5% milk', null]);
		expect(read('1 cup 2% milk')).toEqual([1, 'cup', '2% milk', null]);
	});

	it.each<[string, (string | number | null)[]]>([
		['1 1/2 x', [1.5, null, 'x', null]],
		['1 (14 oz) can tomatoes', [1, 'can', 'tomatoes', '14 oz']],
		['3 cloves', [3, null, 'cloves', null]],
		['2 tomatoes', [2, null, 'tomatoes', null]],
		['8 fl oz milk', [8, 'fl oz', 'milk', null]],
		['T constructor', [null, null, null, 'T constructor']],
		['2 constructor bits', [2, null, 'constructor bits', null]]
	])('still reads %s', (line, expected) => expect(read(line)).toEqual(expected));

	it('reads the same after a round trip through the editor', () => {
		for (const line of ['2-3 cloves garlic, crushed', '1 cup (240 ml) milk', '2 x 400g tins tomatoes']) {
			const once = parseIngredient(line);
			const [again] = textToIngredients(ingredientsToText([once]));
			expect([again.quantity, again.unit, again.food, again.note]).toEqual([once.quantity, once.unit, once.food, once.note]);
		}
	});
});
