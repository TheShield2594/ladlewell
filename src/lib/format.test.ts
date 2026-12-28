import { describe, expect, it } from 'vitest';
import { convertAmount, ingredientColumns, webUrl } from './format';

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

describe('findTimer in other languages', async () => {
	const { findTimer } = await import('./parse');
	it.each([
		['simmer for 20 minutes', 1200],
		['bake 1 hour and 15 minutes', 4500],
		['20 Minuten köcheln lassen', 1200],
		['Cuire 1 heure et 30 minutes', 5400],
		['cocer 10 a 12 minutos', 720],
		['dusit 20 minut', 1200],
		['gotuj 1,5 godziny', 5400],
		['főzd 20 percig', 1200],
		['варити 20 хвилин', 1200],
		['20分煮る', 1200],
		['煮 1小时', 3600],
		['koka i 30 sekunder', 30],
		['3 timer i ovnen', 10800],
		['add 2 tomatoes', null],
		['use a 9 inch pan', null]
	])('%s', (text, want) => expect(findTimer(text)).toBe(want));
});

describe('webUrl', () => {
	it('accepts web addresses and nothing that could run code', () => {
		expect(webUrl('HTTP://example.com/pie')).toBe('http://example.com/pie');
		// Written without slashes, a browser would take it for a page of the site it's on.
		expect(webUrl('https:example.com/pie')).toBe('https://example.com/pie');
		for (const bad of ['javascript:alert(1)', ' JaVaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'Grandma', '/r/pie', '', null, undefined]) expect(webUrl(bad), String(bad)).toBeNull();
	});
});
