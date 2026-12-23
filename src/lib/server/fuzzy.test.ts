import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.LADLEWELL_DATA = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DB = join(process.env.LADLEWELL_DATA, 'test.db');
const { distance } = await import('./fuzzy');
const { listRecipes, queryFromParams, saveRecipe } = await import('./recipes');
const { all, get } = await import('./db');

const add = (name: string, foods: string[] = [], extra = {}) => saveRecipe({ name, ingredients: foods.map((food) => ({ quantity: 1, unit: null, food })), steps: [], ...extra });
add('Zucchini bread', ['zucchini', 'flour']);
add('Crème brûlée', ['cream', 'egg']);
add('Lemon chicken', ['chicken thighs', 'lemon'], { nutrition: { calories: '420 kcal', protein: '38 g' }, tags: ['Weeknight'] });
add('Salad', ['lettuce'], { nutrition: { calories: '1,200 kJ', protein: '4g', fat: '.5 g' } });
add('Sunday lunch', [], { description: 'Grandma’s roast, with gravy' });
const find = (q: string, more = {}) => listRecipes(null, { q, fuzzy: true, sort: 'name', ...more });
const names = (r: { items: { name: string }[] }) => r.items.map((i) => i.name);

describe('close spellings', () => {
	it('counts slips', () => {
		expect([distance('zuchini', 'zucchini'), distance('chikcen', 'chicken'), distance('soup', 'soup'), distance('ab', 'abcdef', 2)]).toEqual([1, 1, 0, 3]);
	});
	it('finds a misspelt word, and says it guessed', () => {
		expect(names(find('zuchini'))).toEqual(['Zucchini bread']);
		expect(find('zuchini').close).toBe(true);
		expect(names(find('zuccinni'))).toEqual(['Zucchini bread']);
		expect(names(find('chikcen'))).toEqual(['Lemon chicken']);
		expect(names(find('zuchi'))).toEqual(['Zucchini bread']);
	});
	it('forgives accents and word order, over name, food and tag', () => {
		expect(names(find('creme brulee'))).toEqual(['Crème brûlée']);
		expect(names(find('chicken lemon'))).toEqual(['Lemon chicken']);
		expect(names(find('gravy roast'))).toEqual(['Sunday lunch']);
		expect(names(find('weeknite chicken'))).toEqual(['Lemon chicken']);
	});
	it('keeps to what was typed when that finds something, or nothing is close', () => {
		expect(find('lemon')).toMatchObject({ total: 1 });
		expect(find('lemon').close).toBeUndefined();
		for (const q of ['xyzzy', 'lemon xyzzy', 'eg%', '', '%']) expect(find(q).close, q).toBeUndefined();
		expect(find('ham').total).toBe(0);
		expect(listRecipes(null, { q: 'zuchini' }).total).toBe(0);
	});
	it('stays within the other filters', () => {
		expect(find('zuchini', { publicOnly: true }).total).toBe(0);
		expect(find('zuchini', { foods: ['lemon'] }).total).toBe(0);
	});
});

describe('nutrition limits', () => {
	const by = (s: string) => names(listRecipes(null, { ...queryFromParams(new URLSearchParams(s)), sort: 'name' }));
	it('filters by what recipes say per serving, whatever unit they say it in', () => {
		expect(by('maxCalories=500')).toEqual(['Lemon chicken', 'Salad']);
		expect(by('maxCalories=300')).toEqual(['Salad']);
		expect(by('minProtein=20')).toEqual(['Lemon chicken']);
		expect(by('minProtein=20&maxCalories=300')).toEqual([]);
		expect(by('maxFat=1')).toEqual(['Salad']);
		expect(by('maxFat=0')).toEqual([]);
		expect(by('maxCalories=x')).toHaveLength(5);
	});
	it('falls back to the estimate when foods say enough', () => {
		expect(get<{ n: string | null }>("SELECT nutrients AS n FROM recipes WHERE name = 'Zucchini bread'")!.n).toBeNull();
		expect(all('SELECT 1 FROM recipes WHERE nutrients IS NOT NULL')).toHaveLength(2);
	});
});
