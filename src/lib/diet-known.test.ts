import { describe, expect, it } from 'vitest';
import { guessFood, recognised } from './diet';

describe('recognised', () => {
	it.each(['red lentils', '200g red lentils', '1 can coconut milk', 'salt to taste', 'all-purpose flour', 'boneless skinless chicken breast', 'extra virgin olive oil', 'vegetable stock', 'chicken stock',
		'kidney beans', '2 tbsp tomato paste', 'free-range eggs', 'frisch gemahlener Pfeffer', 'Schweinefleisch', 'pommes de terre', 'huile d’olive', 'crème fraîche', 'butter at room temperature'])(
		'knows every word of “%s”', (n) => expect(recognised(n)).toBe(true));

	it.each(['stock', 'broth', 'curry paste', 'chilli bean paste', 'chocolate', 'pesto', 'ground round', 'short ribs', 'vegan sausage', 'vegetable lasagna', 'mushroom ravioli', 'pork sausages', 'mixed seeds',
		'worldfood', 'Fleischwurstbrät', 'арахис', '卵', 'jordnötter', 'gluten-free mix', '', '200 g'])(
		'doesn’t vouch for “%s”', (n) => expect(recognised(n)).toBe(false));
});

describe('guessFood in other languages', () => {
	it.each([
		['Erdnüsse', ['peanuts'], 'vegan'], ['100 g Schweinefleisch', [], 'meat'], ['Käse', ['milk'], 'vegetarian'], ['Eier', ['eggs'], 'vegetarian'], ['Weizenmehl', ['gluten'], 'vegan'],
		['beurre de cacahuète', ['peanuts'], 'vegan'], ['pâtes', ['gluten'], 'vegan'], ['œufs', ['eggs'], 'vegetarian'], ['lait de coco', [], 'vegan'], ['noix de muscade', [], 'vegan'],
		['leche', ['milk'], 'vegetarian'], ['pechuga de pollo', [], 'meat'], ['gamberetti', ['crustaceans'], 'pescatarian'], ['pindakaas', ['peanuts'], 'vegan'], ['amêndoas', ['nuts'], 'vegan']
	] as const)('reads “%s”', (n, allergens, diet) => {
		expect(guessFood(n)).toEqual({ allergens, diet });
		expect(recognised(n)).toBe(true);
	});
});

describe('guessFood: names that used to mislead it', () => {
	it('sees what’s in filled pasta and lesser-known shapes', () => {
		for (const n of ['vegetable lasagna', 'mushroom ravioli', 'orzo', 'rigatoni', 'rolled oats']) expect(guessFood(n).allergens, n).toContain('gluten');
	});
	it('doesn’t take plants for the animals they’re named after', () => {
		expect(guessFood('kidney beans')).toEqual({ allergens: [], diet: 'vegan' });
		expect(guessFood('oyster mushrooms')).toEqual({ allergens: [], diet: 'vegan' });
		expect(guessFood('butter beans')).toEqual({ allergens: [], diet: 'vegan' });
	});
});

describe('words that mislead', () => {
	it.each([
		['lait de riz', []], ['leche de arroz', []], ['latte di riso', []], ['leite de arroz', []], ['Reismilch', []], ['rijstmelk', []],
		["lait d'avoine", ['gluten']], ['leche de avena', ['gluten']], ["latte d'avena", ['gluten']], ['leite de aveia', ['gluten']], ['Hafermilch', ['gluten']], ['havermelk', ['gluten']]
	])('%s is a plant milk', (name, allergens) => {
		expect(guessFood(name)).toEqual({ allergens, diet: 'vegan' });
		expect(recognised(name)).toBe(true);
	});

	it('a pan is only bread in Spanish', () => {
		for (const n of ['pan-roasted carrots', 'pan fried potatoes', 'pan-seared mushrooms']) {
			expect(guessFood(n).allergens, n).toEqual([]);
			expect(recognised(n), n).toBe(true);
		}
		expect(guessFood('pan rallado').allergens).toEqual(['gluten']);
	});
});
