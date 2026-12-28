import { describe, expect, it } from 'vitest';
import { convertAmount, formatQuantity, formatSeconds, ingredientColumns, slugify, termSlug, webUrl } from './format';
import { parseIngredient } from './parse';

it.each([[45, '45s'], [60, '1m'], [90, '1m 30s'], [1200, '20m'], [5400, '1h 30m'], [0, '0s']])('a %i second timer reads %s', (s, out) => expect(formatSeconds(s)).toBe(out));

it.each([[0.01, '0.01'], [0.0125, '0.013'], [0.002, '0.002'], [0.05, '0.05'], [0.125, '⅛'], [1.01, '1'], [1.5, '1½'], [2.45, '2.45'], [0.995, '1'], [0, '']])('%d reads %s', (q, out) => expect(formatQuantity(q)).toBe(out));
it('tiny amounts are written out, so they read back as they were', () => {
	expect(formatQuantity(1e-7)).toBe('0.0000001');
	expect(formatQuantity(2.54e-9)).toBe('0.0000000025');
	expect(parseIngredient(`${formatQuantity(1e-7)} x`).quantity).toBe(1e-7);
});
describe('slugs of tags, categories and tools', () => {
	it('stay as they were for names in plain letters', () => {
		for (const s of ['Quick & easy', 'Crème brûlée', '30-minute meals', 'Jalapeño', '½ sheet pan', 'x'.repeat(90)]) expect(termSlug(s)).toBe(slugify(s));
	});
	it('keep the letters of other scripts apart', () => {
		expect(['суп', '和食', 'Їжа', 'йод', 'иод', 'がき', 'かき', '스프', 'łosoś', 'हिंदी'].map(termSlug)).toEqual(['суп', '和食', 'їжа', 'йод', 'иод', 'がき', 'かき', '스프', 'łosos', 'हिंदी']);
	});
	it('tell names without letters apart too', () => {
		expect(termSlug('🍕')).not.toBe(termSlug('🔥'));
		expect(termSlug('❤️ Pizza')).toBe('pizza');
	});
});
it('small amounts show as decimals too', () => expect(formatQuantity(0.004, false)).toBe('0.004'));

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
		['Bake for 1/2 hour', 1800],
		['Bake 1 1/2 hours', 5400],
		['Bake 1-1/2 hours', 5400],
		['Bake 1½ hours', 5400],
		['Bake 1 ½ hours', 5400],
		['rest ½ hour', 1800],
		['rest 1⁄2 hour', 1800],
		['chill ⅔ hour', 2400],
		['chill for 1/2 to 1 hour', 3600],
		['chill for 1/2-3/4 hour', 2700],
		['chill for 1 to 1 1/2 hours', 5400],
		['chill 1-1½ hours', 5400],
		['Heat to 350 1/2 hour ahead', 1800],
		['1 1/2 Stunden backen', 5400],
		['after a 10-minute rest', 600],
		['a 15- to 20-minute simmer', 1200],
		['Cuire 1h30', 5400],
		['Cuire 1 h 30 à 180 °C', 5400],
		['Cuire 1 h 30 min', 5400],
		['Cuire 1 h', 3600],
		['Cuire 1 h 30 g de beurre', 3600],
		['Cuire 1 h 30 grammes de beurre', 3600],
		['Cuire 1 h à 2 heures', 7200],
		['Cuire 1h30 à 2 heures', 7200],
		['Cuire 1h30-2h', 7200],
		['bake 45 minutes to 1 hour', 3600],
		['rest 1 hour to 10 minutes before serving', 3600],
		['add 1/2 cup water, then simmer 20 minutes', 1200],
		['cut into 1/2-inch pieces', null],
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
