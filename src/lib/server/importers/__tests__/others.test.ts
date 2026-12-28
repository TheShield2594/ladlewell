import { describe, expect, it } from 'vitest';
import { zipSync, strToU8, gzipSync } from 'fflate';
import { extractFromHtml } from '../schemaorg';
import { paprika, tandoor, csv } from '../others';
import { parseDuration, parseIngredient, findTimer } from '$lib/parse';
import { unzip } from '../zip';

describe('parsers', () => {
	it.each([
		['PT1H30M', 90], ['P0DT0H45M', 45], ['1 hour 30 minutes', 90], ['1 1/2 hrs', 90], ['90 min', 90], ['1:15', 75], ['45', 45], ['2 days', 2880], ['½ hour', 30], ['', null], ['soon', null]
	])('duration %s → %s', (i, o) => expect(parseDuration(i)).toBe(o));

	it.each([
		['2 1/2 cups flour, sifted', { quantity: 2.5, unit: 'cups', food: 'flour', note: 'sifted' }],
		['½ tsp salt', { quantity: 0.5, unit: 'tsp', food: 'salt' }],
		['1½ lb chicken thighs (boneless)', { quantity: 1.5, unit: 'lb', food: 'chicken thighs', note: 'boneless' }],
		['1 (14 oz) can tomatoes', { quantity: 1, unit: 'can', food: 'tomatoes', note: '14 oz' }],
		['3 eggs', { quantity: 3, unit: null, food: 'eggs' }],
		['Salt and pepper to taste', { note: 'Salt and pepper to taste' }],
		['200g butter', { quantity: 200, unit: 'g', food: 'butter' }],
		['2-3 tbsp olive oil', { quantity: 2, unit: 'tbsp', food: 'olive oil' }]
	])('ingredient %s', (line, expected) => expect(parseIngredient(line)).toMatchObject(expected));

	it('timers', () => {
		expect(findTimer('Simmer for 20 minutes')).toBe(1200);
		expect(findTimer('Bake 25-30 mins')).toBe(1800);
		expect(findTimer('Stir well')).toBeNull();
	});
});

describe('URL scraping', () => {
	it('reads JSON-LD inside @graph with HowToSections', () => {
		const html = `<html><head><script type="application/ld+json">${JSON.stringify({
			'@context': 'https://schema.org',
			'@graph': [{ '@type': 'WebPage' }, {
				'@type': ['Recipe'], name: 'Shakshuka &amp; bread', image: [{ url: '/img/s.jpg' }], recipeYield: ['4', '4 servings'],
				totalTime: 'PT35M', recipeIngredient: ['6 eggs', '1 tbsp cumin'], keywords: 'eggs, brunch',
				recipeInstructions: [{ '@type': 'HowToSection', name: 'Sauce', itemListElement: [{ '@type': 'HowToStep', text: 'Simmer 15 minutes.' }] }, { '@type': 'HowToStep', text: 'Crack the eggs in.' }]
			}]
		})}</script></head></html>`;
		const { draft, imageUrl } = extractFromHtml(html, 'https://site.test/r/1');
		expect(draft.name).toBe('Shakshuka & bread');
		expect(draft.servings).toBe(4);
		expect(draft.totalMinutes).toBe(35);
		expect(draft.tags).toEqual(['eggs', 'brunch']);
		expect(draft.steps).toEqual([
			{ section: 'Sauce', text: 'Simmer 15 minutes.', timerSeconds: 900 },
			{ section: null, text: 'Crack the eggs in.', timerSeconds: null }
		]);
		expect(imageUrl).toBe('https://site.test/img/s.jpg');
	});
	const page = (...ld: string[]) => `<html><head><meta property="og:image" content="/og.jpg">${ld.map((l) => `<script type="application/ld+json">${l}</script>`).join('')}</head></html>`;
	const read = (recipe: object, ...more: object[]) => extractFromHtml(page(JSON.stringify([{ '@type': 'Recipe', name: 'Pie', recipeIngredient: ['1 egg'], ...recipe }, ...more])), 'https://site.test/r/');
	const texts = (recipe: object, ...more: object[]) => read(recipe, ...more).draft.steps.map((s) => (s.section ? `${s.section}: ${s.text}` : s.text));

	it('reads steps kept in lists, list items and directions', () => {
		expect(texts({ recipeInstructions: { '@type': 'ItemList', itemListElement: [
			{ '@type': 'ListItem', position: 2, item: { '@type': 'HowToStep', text: 'Bake.' } },
			{ '@type': 'ListItem', position: 1, item: { '@type': 'HowToStep', text: 'Mix.' } }
		] } })).toEqual(['Mix.', 'Bake.']);
		expect(texts({ recipeInstructions: [
			{ '@type': 'HowToStep', name: 'Dough', itemListElement: [{ '@type': 'HowToDirection', text: 'Rub in the butter.' }, { '@type': 'HowToTip', text: 'Keep it cold.' }] },
			{ '@type': 'http://schema.org/HowToSection', name: 'Filling', itemListElement: [{ '@type': 'HowToDirection', text: 'Slice the apples.' }] },
			{ '@type': 'ListItem', name: 'Serve warm.' }
		] })).toEqual(['Rub in the butter. Keep it cold.', 'Filling: Slice the apples.', 'Serve warm.']);
	});

	it('follows @id references to photos and steps', () => {
		const photo = { '@type': 'ImageObject', '@id': 'https://site.test/r/#primaryimage', url: 'https://site.test/pie.jpg' };
		expect(read({ image: { '@id': photo['@id'] } }, photo).imageUrl).toBe('https://site.test/pie.jpg');
		// Nothing on the page says what it is: the page's own photo, not an address that is no picture.
		expect(read({ image: { '@id': 'https://site.test/r/#primaryimage' } }).imageUrl).toBe('https://site.test/og.jpg');
		expect(read({ image: { '@id': 'https://site.test/pie.webp' } }).imageUrl).toBe('https://site.test/pie.webp');
		expect(texts({ recipeInstructions: [{ '@id': '#s1' }] }, { '@type': 'HowToStep', '@id': '#s1', text: 'Mix.' })).toEqual(['Mix.']);
	});

	it('reads JSON-LD with line breaks inside its strings', () => {
		const html = page('{"@type":"Recipe","name":"Pie","recipeIngredient":["1 egg"],\n"description":"Say \\"yes\\"\n\tto pie","recipeInstructions":"Mix.\nBake."}');
		const { draft } = extractFromHtml(html, 'https://site.test/');
		expect(draft.description).toMatch(/^Say "yes"\s+to pie$/);
		expect(draft.steps.map((s) => s.text)).toEqual(['Mix.', 'Bake.']);
	});
	it('explains when there is no recipe', () => {
		expect(() => extractFromHtml('<html><body>hi</body></html>', 'https://x.test')).toThrow(/Couldn't find a recipe/);
	});
});

describe('a damaged entry', () => {
	const broken = strToU8('{"name": "Half');
	it('is named, and the rest of a Paprika archive still comes in', () => {
		const files = unzip(zipSync({ 'A.paprikarecipe': gzipSync(broken), 'B.paprikarecipe': gzipSync(strToU8(JSON.stringify({ name: 'Scones' }))) }));
		expect([...(paprika(files).recipes as Iterable<unknown>)]).toMatchObject([{ failed: expect.stringMatching(/^A\.paprikarecipe: /) }, { draft: { name: 'Scones' } }]);
	});
	it('does not stop a Tandoor archive either', () => {
		const files = unzip(zipSync({ '1.zip': strToU8('not a zip at all'), '2.zip': zipSync({ 'recipe.json': strToU8(JSON.stringify({ name: 'Dal' })) }) }));
		expect([...(tandoor(files).recipes as Iterable<unknown>)]).toMatchObject([{ failed: expect.stringMatching(/^1\.zip: /) }, { draft: { name: 'Dal' } }]);
	});
});

describe('Paprika', () => {
	it('reads gzipped recipes with photos', () => {
		const rec = { uid: 'P1', name: 'Scones', ingredients: 'FOR THE DOUGH:\n350g flour\n85g butter', directions: '1. Mix.\n2. Bake for 12 minutes.', servings: '8', categories: ['Baking'], rating: 5, photo_data: Buffer.from([0xff, 0xd8, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).toString('base64') };
		const files = unzip(zipSync({ 'Scones.paprikarecipe': gzipSync(strToU8(JSON.stringify(rec))) }));
		const [r] = [...(paprika(files).recipes as Iterable<any>)];
		expect(r.draft.ingredients[0]).toMatchObject({ section: 'FOR THE DOUGH', quantity: 350, unit: 'g', food: 'flour' });
		expect(r.draft.steps).toHaveLength(2);
		expect(r.draft.steps[1].timerSeconds).toBe(720);
		expect(r.rating).toBe(5);
		expect(r.image[0]).toBe(0xff);
	});
});

describe('Tandoor', () => {
	it('reads a zip of zips', () => {
		const inner = zipSync({ 'recipe.json': strToU8(JSON.stringify({ name: 'Dal', servings: 4, working_time: 10, waiting_time: 30, keywords: [{ name: 'vegan' }], steps: [{ name: '', instruction: 'Simmer 30 minutes', ingredients: [{ amount: 200, unit: { name: 'g' }, food: { name: 'lentils' }, note: 'rinsed' }] }] })), 'image.jpg': new Uint8Array([0xff, 0xd8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) });
		const files = unzip(zipSync({ 'export/1.zip': inner }));
		const [r] = [...(tandoor(files).recipes as Iterable<any>)];
		expect(r.draft).toMatchObject({ name: 'Dal', servings: 4, prepMinutes: 10, totalMinutes: 40, tags: ['vegan'] });
		expect(r.draft.ingredients[0]).toMatchObject({ quantity: 200, unit: 'g', food: 'lentils', note: 'rinsed' });
	});
});

describe('CSV', () => {
	it('handles quoted multi-line cells', () => {
		const b = csv('Title,Ingredients,Directions,Servings\n"Toast","1 slice bread\n1 tbsp butter","Toast it.\nButter it.",1\n');
		const [r] = [...(b.recipes as Iterable<any>)];
		expect(r.draft.ingredients).toHaveLength(2);
		expect(r.draft.steps).toHaveLength(2);
	});
});

import { ingredientColumns } from '$lib/format';
describe('ingredient display', () => {
	it('does not repeat "to taste"', () => expect(ingredientColumns({ food: 'salt', note: 'to taste' })).toEqual({ what: 'salt', amount: 'to taste' }));
	it('pluralises spelled-out units', () => expect(ingredientColumns({ quantity: 2, unit: 'tablespoon', food: 'olive oil' }).amount).toBe('2 tablespoons'));
	it('scales', () => expect(ingredientColumns({ quantity: 1.5, unit: 'cup', food: 'rice' }, 2).amount).toBe('3 cups'));
});
