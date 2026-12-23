import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cooklangRecipe, mealMasterRecipe } from '../notes';
import { isFailure, type ImportedRecipe } from '../types';

// The importer index opens the database: a fresh one, made before it does.
process.env.LADLEWELL_DATA = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DB = join(process.env.LADLEWELL_DATA, 'test.db');
const { openFile } = await import('../index');

const open = (bytes: Uint8Array, name: string) => {
	const b = openFile(bytes, name);
	return { source: b.source, recipes: [...(b.recipes as Iterable<ImportedRecipe>)] };
};
const short = (d: ImportedRecipe['draft']) => d.ingredients.map((i) => [i.section ?? null, i.quantity ?? null, i.unit ?? null, i.food ?? null, i.note ?? null]);

describe('Mela', () => {
	const recipe = {
		id: 'example.com/dal', title: 'Dal', text: 'From [here](https://example.com)', images: [Buffer.from([0xff, 0xd8, 0xff]).toString('base64')], categories: ['Dinner'],
		yield: '4 servings', prepTime: '10 min', cookTime: '1 hour', totalTime: '', ingredients: '200 g red lentils\n# Tadka\n2 tbsp ghee', instructions: '# Lentils\nSimmer for 20 minutes.\n# Tadka\nHeat the **ghee**.',
		notes: 'Good cold.', nutrition: '', link: 'https://example.com/dal', favorite: true
	};
	it('reads a library and a single recipe', () => {
		const { source, recipes } = open(zipSync({ 'a.melarecipe': strToU8(JSON.stringify(recipe)), 'b.melarecipe': strToU8('{oops') }), 'Recipes.melarecipes');
		expect(source).toBe('mela');
		expect(isFailure(recipes[1])).toBe(true);
		const { draft: d, image, favorite, externalId } = recipes[0];
		expect([externalId, favorite, image?.length]).toEqual(['example.com/dal', true, 3]);
		expect(d).toMatchObject({ name: 'Dal', description: 'From here', servings: 4, prepMinutes: 10, cookMinutes: 60, totalMinutes: null, sourceUrl: 'https://example.com/dal', categories: ['Dinner'] });
		expect(short(d)).toEqual([[null, 200, 'g', 'red lentils', null], ['Tadka', 2, 'tbsp', 'ghee', null]]);
		expect(d.steps).toEqual([{ section: 'Lentils', text: 'Simmer for 20 minutes.', timerSeconds: 1200 }, { section: 'Tadka', text: 'Heat the ghee.', timerSeconds: null }]);
		expect(open(strToU8(JSON.stringify(recipe)), 'Dal.melarecipe').recipes[0].draft.name).toBe('Dal');
	});
});

describe('Cookmate', () => {
	it('reads the cookbook XML with its photos', () => {
		const xml = `<?xml version="1.0" encoding="UTF-8"?><cookbook version="1"><recipe><title>Mac &amp; cheese</title><preptime>10 min</preptime><cooktime>30 min</cooktime>
			<description><li>Creamy.</li></description><ingredient><li>Sauce:</li><li>500 ml milk</li><li>200 g cheddar, grated</li></ingredient><recipetext><li>Boil the pasta.</li><li>Bake for 20 minutes.</li></recipetext>
			<url>https://example.com/mac</url><imagepath>/storage/images/mac.jpg</imagepath><quantity>4</quantity><comments><li>Freeze it.</li></comments><category>Dinner</category><video/></recipe><recipe><title>Toast</title><ingredient><li>1 slice bread</li></ingredient></recipe></cookbook>`;
		const { source, recipes } = open(zipSync({ 'my_recipes.xml': strToU8(xml), 'images/mac.jpg': new Uint8Array([1, 2]) }), 'backup.mcb');
		expect(source).toBe('cookmate');
		expect(recipes.map((r) => r.draft.name)).toEqual(['Mac & cheese', 'Toast']);
		expect(recipes[0].image).toHaveLength(2);
		expect(recipes[0].draft).toMatchObject({ servings: 4, prepMinutes: 10, cookMinutes: 30, description: 'Creamy.', categories: ['Dinner'], sourceUrl: 'https://example.com/mac', notes: [{ title: '', text: 'Freeze it.' }] });
		expect(short(recipes[0].draft)).toEqual([['Sauce', 500, 'ml', 'milk', null], ['Sauce', 200, 'g', 'cheddar', 'grated']]);
		expect(recipes[0].draft.steps.map((s) => s.text)).toEqual(['Boil the pasta.', 'Bake for 20 minutes.']);
		expect(open(strToU8(xml), 'my_recipes.xml').recipes).toHaveLength(2);
	});
});

describe('recipes that share a name', () => {
	const ids = (r: ImportedRecipe[]) => new Set(r.map((x) => x.externalId)).size;
	it('stay separate recipes', () => {
		const xml = (n: number) => `<recipe><title>Pancakes</title><ingredient><li>${n} eggs</li></ingredient></recipe>`;
		expect(ids(open(strToU8(`<cookbook>${xml(1)}${xml(2)}</cookbook>`), 'a.xml').recipes)).toBe(2);
		const card = (n: number) => `----- Recipe via Meal-Master (tm) v8.01\n\n      Title: Pancakes\n      Yield: 1\n\n      ${n}    Eggs\n\n  Fry.\n\n-----\n`;
		expect(ids(open(strToU8(card(1) + card(2) + card(1)), 'a.mmf').recipes)).toBe(2);
	});
});

describe('Cooklang', () => {
	const src = `---
title: Easy Pancakes
servings: 3
tags:
  - breakfast
  - quick
---
-- a comment
== Batter ==
Crack the @eggs{3} into a #mixing bowl{}, then add @plain flour{125%g}, @milk{1/2%l} -- cold
and @sea salt{=1%pinch}(finely ground).

> Rest the batter
> if you can.

= Cooking
Melt @butter in a #pan on a low heat [- not too hot -] for ~{5%minutes}.

Fry with more @butter and @?maple syrup{some}.`;
	it('reads ingredients, tools, timers, sections and notes', () => {
		const d = cooklangRecipe(src, 'x/Pancakes.cook');
		expect(d).toMatchObject({ name: 'Easy Pancakes', servings: 3, tags: ['breakfast', 'quick'], tools: ['mixing bowl', 'pan'], notes: [{ title: '', text: 'Rest the batter if you can.' }] });
		expect(short(d)).toEqual([
			['Batter', 3, null, 'eggs', null], ['Batter', 125, 'g', 'plain flour', null], ['Batter', 0.5, 'l', 'milk', null], ['Batter', null, null, 'sea salt', '1 pinch, finely ground'],
			['Cooking', null, null, 'butter', null], ['Cooking', null, null, 'maple syrup', 'some, optional']
		]);
		expect(d.steps).toEqual([
			{ section: 'Batter', text: 'Crack the eggs into a mixing bowl, then add plain flour, milk and sea salt.', timerSeconds: null, ingredients: [0, 1, 2, 3] },
			{ section: 'Cooking', text: 'Melt butter in a pan on a low heat for 5 minutes.', timerSeconds: 300, ingredients: [4] },
			{ section: 'Cooking', text: 'Fry with more butter and maple syrup.', timerSeconds: null, ingredients: [4, 5] }
		]);
	});
	it('is quick with a file full of brackets that never close', () => {
		const started = performance.now();
		for (const s of ['@a{', '@a(', '[-', '@']) cooklangRecipe(s.repeat(60_000), 'x.cook');
		expect(performance.now() - started).toBeLessThan(2000);
	});
	it('takes the name from the file, and older >> metadata', () => {
		expect(cooklangRecipe('>> servings: 2|4\n>> source: https://example.com\nMix @flour and @water{2%cups}.', 'Dough.cook')).toMatchObject({ name: 'Dough', servings: 2, sourceUrl: 'https://example.com', ingredients: [{ food: 'flour' }, { food: 'water', quantity: 2, unit: 'cups' }] });
		expect(open(zipSync({ 'Breads/Dough.cook': strToU8('Mix @flour.') }), 'recipes.zip')).toMatchObject({ source: 'cooklang', recipes: [{ externalId: 'Breads/Dough' }] });
	});
});

describe('MealMaster', () => {
	const src = `MMMMM----- Recipe via Meal-Master (tm) v8.05

      Title: Caf\u00e9 Cake
 Categories: Cakes, Desserts
      Yield: 8 Servings

  1 1/2 c  Flour; sifted                       2 lg Eggs
    1/2 ts Salt                                1 c  Strong coffee; cold,
                                                    -not instant
MMMMM--------------------------ICING--------------------------------
      8 oz Cream cheese
           Vanilla to taste

  Mix the flour and salt. Beat in
  the eggs.

  Bake for 40 minutes.

MMMMM

----- Recipe via Meal-Master (tm) v8.01

      Title: Toast
 Categories: None
      Yield: 1

      1 sl Bread

  Toast it.

-----
`;
	it('reads both columns, sections and wrapped lines', () => {
		const d = mealMasterRecipe(src.slice(0, src.indexOf('----- Recipe via Meal-Master (tm) v8.01')));
		expect(d).toMatchObject({ name: 'Café Cake', servings: 8, categories: ['Cakes', 'Desserts'] });
		expect(short(d)).toEqual([
			[null, 1.5, 'cup', 'Flour', 'sifted'], [null, 0.5, 'tsp', 'Salt', null], [null, 2, null, 'Eggs', 'large'], [null, 1, 'cup', 'Strong coffee', 'cold, not instant'],
			['ICING', 8, 'oz', 'Cream cheese', null], ['ICING', null, null, 'Vanilla to taste', null]
		]);
		expect(d.steps).toEqual([{ section: null, text: 'Mix the flour and salt. Beat in the eggs.', timerSeconds: null }, { section: null, text: 'Bake for 40 minutes.', timerSeconds: 2400 }]);
	});
	it('reads a file of several, in an old encoding', () => {
		const { source, recipes } = open(new Uint8Array(Buffer.from(src, 'latin1')), 'cakes.mmf');
		expect(source).toBe('mealmaster');
		expect(recipes.map((r) => r.draft.name)).toEqual(['Café Cake', 'Toast']);
		expect(recipes[1].draft).toMatchObject({ categories: [], ingredients: [{ quantity: 1, unit: 'slice', food: 'Bread' }], steps: [{ text: 'Toast it.' }] });
	});
});
