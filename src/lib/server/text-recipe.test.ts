import { describe, expect, it } from 'vitest';
import { isIngredientsHeading, parseRecipeText } from './text-recipe';

const foods = (t: string) => parseRecipeText(t).ingredients.map((i) => i.food ?? i.note);

describe('pasted text', () => {
	it('keeps ingredients that start like "cook", "prep" or "total"', () => {
		const d = parseRecipeText('Baked beans\nServes 4\nPrep time: 10 minutes\nCook 1 hour\n\nIngredients\n2 cups beans\nCooking spray\nPrepared mustard\nTotal Greek yogurt\n\nMethod\nMix and bake.');
		expect(d).toMatchObject({ servings: 4, prepMinutes: 10, cookMinutes: 60 });
		expect(d.ingredients.map((i) => i.food ?? i.note)).toEqual(['beans', 'Cooking spray', 'Prepared mustard', 'Total Greek yogurt']);
		expect(d.steps.map((s) => s.text)).toEqual(['Mix and bake.']);
	});

	it.each([
		['Zutaten für 4 Personen:', 'Zubereitung:', 4],
		['Zutaten', 'Zubereitung', null],
		['Ingrédients (pour 6 personnes)', 'Préparation', 6],
		['## Ingredientes', '## Elaboración', null],
		['Ingredienti per 2 persone', 'Procedimento', 2],
		['材料(4人分)', '作り方', 4],
		['Ingredients (serves 8)', 'Directions', 8]
	])('reads the headings %s / %s', (ing, steps, servings) => {
		const d = parseRecipeText(`Kuchen\n${ing}\n500 g Mehl\n1 Prise Salz\n${steps}\nAlles verrühren.\n\nBacken.`);
		expect(d.servings).toBe(servings);
		expect(d.ingredients).toHaveLength(2);
		expect(d.steps.map((s) => s.text)).toEqual(['Alles verrühren.', 'Backen.']);
	});

	it('takes servings from a line of their own, and leaves an ingredient line alone', () => {
		expect(parseRecipeText('Suppe\n4 Portionen\nZutaten\n1 l Wasser').servings).toBe(4);
		expect(isIngredientsHeading('Ingredients 2 eggs')).toBe(false);
		expect(foods('Eggs\nIngredients:\n2 eggs')).toEqual(['eggs']);
	});
});
