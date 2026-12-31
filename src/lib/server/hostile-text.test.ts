import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8 } from 'fflate';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { usernameBase } = await import('./db');
const { textToIngredients, lineToIngredient } = await import('$lib/editor');
const { cleanText, findTimer, parseDuration, parseIngredient } = await import('$lib/parse');
const { convertText } = await import('$lib/convert-text');
const { guessFood } = await import('$lib/diet');
const { mentions } = await import('$lib/step-ingredients');
const { parseRecipeText } = await import('./text-recipe');
const { splitFoods } = await import('./mealplan');
const { extractFromHtml, imageUrlOf, normalizeSchemaRecipe, parseJsonLd, recipesIn } = await import('./importers/schemaorg');
const more = await import('./importers/more');
const notes = await import('./importers/notes');
const others = await import('./importers/others');
const { mealieBackup, mealieApi } = await import('./importers/mealie');
const { actions: newRecipe } = await import('../../routes/(app)/r/new/+page.server');

/*
 * Everything runs in one process, so text that takes a reader a minute stops the server for everyone for that minute.
 * Each of these is text no person writes, of a size anyone can send. It's read in a moment, or turned down.
 */
const n = 100_000;
const r = (s: string, times = n) => s.repeat(times);
/** Names for more columns than any table has. */
const columns = Array.from({ length: 10_000 }, (_, i) => `c${i}`);
const zip = (files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]));
const all = (b: { recipes: unknown }) => [...(b.recipes as Iterable<unknown>)];
const paste = (text: string) => {
	const f = new FormData();
	f.set('text', text);
	return newRecipe.text({ request: new Request('http://x/', { method: 'POST', body: f }), locals: { user: { id: 'u' } } } as never);
};

const cases: [string, () => unknown][] = [
	['open link brackets in an ingredient', () => lineToIngredient(r('['))],
	['a heading of spaces', () => textToIngredients(`###${r(' ')}x\u2028x`)],
	['spaces in an ingredient', () => parseIngredient(`1 (${r(' (')}`)],
	['digits in a duration', () => parseDuration(r('1'))],
	['digits in a step', () => findTimer(r('1'))],
	['spaces in a step', () => findTimer(`1${r(' ')}x`)],
	['tags that never end', () => cleanText(r('<'))],
	['paragraphs that never end', () => cleanText(r('</p><p'))],
	['a user name of dots', () => usernameBase(`a${r('.')}a`)],
	['amounts to convert', () => convertText(r('1 inch deep. '), 'metric')],
	['a long food name', () => guessFood(r('and '))],
	['a long step asked about many foods', () => { const step = r('stir '); for (let i = 0; i < 1000; i++) mentions(step, 'flour'); }],
	['a pasted line of spaces', () => parseRecipeText(`x\nprep${r(' ')}x\u2028x`)],
	['commas in a meal rule', () => splitFoods([r('a,')], ['a, b'])],
	['many meal rule foods', () => splitFoods(Array.from({ length: 1000 }, () => r('a,', 500)), ['a, b'])],
	['pasted scripts that never end', () => paste(`<p>${r('<script')}`)],
	['pasted tags that never end', () => paste(`<p>${r('<br')}`)],
	['spaces in keywords', () => normalizeSchemaRecipe({ name: 'x', keywords: `a${r(' ')}b` })],
	['quotes in JSON-LD', () => { try { parseJsonLd(`{"a": ${r('"\\')}`); } catch { /* not JSON */ } }],
	['nested photo lists', () => imageUrlOf(JSON.parse(`${r('[', 40)}${r(']', 40)}`))],
	['a step made of itself', () => recipesIn([{ '@type': 'Recipe', recipeInstructions: { '@id': 'a' } }, { '@id': 'a', name: 'x', itemListElement: Array.from({ length: 1000 }, () => ({ '@id': 'a' })) }]).map((x) => normalizeSchemaRecipe(x))],
	['front matter of spaces', () => more.parseFrontMatter(`a: b${r(' ')}b\nc: ${r(' ')}x\u2028x\n- ${r(' ')}x\u2028x`)],
	['a file that opens with blank lines', () => all(more.chowdown(zip({ '_recipes/a.md': `---${r('\n')}x` })))],
	['Markdown that never closes', () => more.chowdownRecipe({}, r('![') + r('[a](') + r('*a '))],
	['Mela text that never closes', () => notes.melaRecipe({ title: 'x', text: r('[') + r('[a](') + r('*a '), ingredients: `#${r(' ')}x\u2028x` })],
	['a Cooklang note of spaces', () => notes.cooklangRecipe(`>>${r(' ')}\n==${r(' ')}=${r(' ')}x`, 'a.cook')],
	['a Cooklang step with many foods', () => notes.cooklangRecipe(Array.from({ length: 20_000 }, (_, i) => `@a${i}`).join(' '), 'a.cook')],
	['a MealMaster title of spaces', () => notes.mealMasterRecipe(`title:${r(' ')}x\u2028x`)],
	['a MealMaster heading of dashes', () => notes.mealMasterRecipe(`title: x\nyield: 1\n\n-----a${r('-')}b`)],
	['a MealMaster line of dashes', () => notes.mealMasterRecipe(`title: x\nyield: 1\n\n      1 c  egg\n        ${r('-')}x\u2028x`)],
	['a Cooklang heading of equals signs', () => notes.cooklangRecipe(`=a${r('=')}b`, 'a.cook')],
	['many lines of Cook’n instructions', () => more.cooknSteps(r('a\n'))],
	['a Cook’n list item of spaces', () => more.cooknSteps(`- ${r(' ')}x\u2028x\nb`)],
	['spaces in a Copy Me That page', () => all(more.copyMeThat(zip({ 'recipes.html': `<a ${r(' ')}><div class="recipe">${r('<')}</div>` })))],
	['a CSV with many columns', () => all(others.csv(`title,${columns.join(',')}\n${r('x\n', 50_000)}`))],
	['Cook’n rows with many columns', () => more.parseDsv(`${columns.join('||||')}!@#%^&*()${r('x!@#%^&*()', 5000)}`)]
];

describe('text made to be slow', () => {
	it.each(cases)('%s', { timeout: 20_000 }, async (_, read) => {
		const start = performance.now();
		await read(); // a slow one took far longer than this, even on a busy machine
		expect(performance.now() - start).toBeLessThan(4000);
	});

	it('is refused as a Mealie address', async () => {
		await expect(mealieApi({ baseUrl: `http://x${r('/')}x`, token: 't' })).rejects.toThrow('must start with');
	});

	it('is read once where parts of a page are inside each other', () => {
		const deep = (open: string, close: string) => `${r(open, 300)}${'1 egg '.repeat(100)}${r(close, 300)}`;
		const { draft } = extractFromHtml(deep('<div itemprop="recipeIngredient">', '</div>'), 'https://x.test/');
		expect(draft.ingredients).toHaveLength(1);
		const [cmt] = all(more.copyMeThat(zip({ 'recipes.html': `<div class="recipe"><div id="recipeIngredients">${deep('<ul><li>', '</li></ul>')}</div></div>` }))) as { draft: { ingredients: unknown[] } }[];
		expect(cmt.draft.ingredients).toHaveLength(1);
	});

	it('is read once where a file repeats itself', () => {
		const part = '---\ntitle: Dough\ningredients:\n- 1 egg\n---\n';
		const [pizza] = all(more.chowdown(zip({ '_components/dough.md': part, '_recipes/pizza.md': `---\ntitle: Pizza\ncomponents:\n${r('- dough\n', 1000)}---\n` }))) as { draft: { ingredients: unknown[] } }[];
		expect(pizza.draft.ingredients).toHaveLength(1);
		const foods = { ingredient_foods: [{ id: 'f', name: 'flour' }, { id: 's', name: 'starch' }], ingredient_foods_substitutions: Array.from({ length: 5000 }, (_, i) => ({ food_id: 'f', substitute_food_id: 's', position: i })) };
		const db = { ...foods, recipes: [{ id: 'r', name: 'Bread' }], recipes_ingredients: Array.from({ length: 5000 }, (_, i) => ({ id: `i${i}`, recipe_id: 'r', food_id: 'f' })) };
		const [bread] = all(mealieBackup(zip({ 'database.json': JSON.stringify(db) }))) as { draft: { ingredients: { foodSubstitutes: string[] }[] } }[];
		expect(bread.draft.ingredients).toHaveLength(5000);
		expect(bread.draft.ingredients[0].foodSubstitutes).toHaveLength(20);
	});
});

describe('the same readers on what people do write', () => {
	it('keep the pieces they always found', () => {
		expect(lineToIngredient('1 batch [[Pie dough]]')).toMatchObject({ quantity: 1, refName: 'Pie dough' });
		expect(textToIngredients('## Sauce\n1 egg')[0].section).toBe('Sauce');
		expect(parseIngredient('2 cups flour (sifted, twice), divided')).toMatchObject({ quantity: 2, food: 'flour', note: 'divided, sifted, twice' });
		expect(cleanText('<p class="a">One</p>\n<p>Two &amp; <b>three</b></p>')).toBe('One\n\nTwo & three');
		expect(parseJsonLd('{"a": "one\ntwo\\"\tthree", "b": "\\\\"}')).toEqual({ a: 'one\ntwo"\tthree', b: '\\' });
		expect(more.parseFrontMatter('title: Soup # mine\ntags:\n  - a\n  - "b # c"')).toEqual({ title: 'Soup', tags: ['a', 'b # c'] });
		expect(notes.cooklangRecipe('>> servings: 4\n== Sauce ==\nAdd @salt{} and @salt.', 'a.cook')).toMatchObject({ servings: 4, ingredients: [{ section: 'Sauce', food: 'salt' }] });
		expect(splitFoods(['Beans, baked, rice'], ['beans, baked'])).toEqual(['Beans, baked', 'rice']);
	});

	it('keep a line too long to take apart as it is', () => {
		const line = `1 cup ${r('x', 2000)}`;
		expect(parseIngredient(line)).toEqual({ food: null, note: line, originalText: line });
	});
});
