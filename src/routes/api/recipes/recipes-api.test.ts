import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { run } = await import('$lib/server/db');
const auth = await import('$lib/server/auth');
const recipes = await import('$lib/server/recipes');
const list = await import('./+server');
const one = await import('./[slug]/+server');

const id = auth.createUser('ana@x.test', 'Ana', 'password1', true, 'home');
const user = { id, name: 'Ana', householdId: 'home', isAdmin: true };
const call = (body: unknown, slug = '') => ({ params: { slug }, locals: { user, locale: 'en' }, request: new Request('http://x.test/', { method: 'POST', body: JSON.stringify(body) }) }) as never;
const post = async (body: unknown) => (await list.POST(call(body))).json();
const put = async (slug: string, body: unknown) => (await one.PUT(call(body, slug))).json();
const page = async (query: string) => (await list.GET({ url: new URL(`http://x.test/api/recipes?${query}`), locals: { user } } as never)).json();

describe('a recipe over the API', () => {
	it('takes text lines on PUT as on POST', async () => {
		const made = await post({ name: 'Cake', ingredients: ['1 cup flour'], steps: ['Bake for 20 minutes'] });
		expect(made.steps[0].timerSeconds).toBe(1200);
		const r = await put(made.slug, { ingredients: ['2 eggs'], steps: ['Mix', 'Rest for 10 minutes'] });
		expect(r.name).toBe('Cake');
		expect(r.ingredients).toMatchObject([{ quantity: 2, food: 'eggs' }]);
		expect(r.steps).toMatchObject([{ text: 'Mix', timerSeconds: null }, { text: 'Rest for 10 minutes', timerSeconds: 600 }]);
	});

	it('links the recipe a text line names in brackets', async () => {
		const sauce = await post({ name: 'White sauce', ingredients: ['500 ml milk'] });
		const bake = await post({ name: 'Bake', ingredients: ['2 cups [[White sauce]]', '[[No such recipe]]'] });
		expect(bake.ingredients[0]).toMatchObject({ quantity: 2, food: 'White sauce', refSlug: sauce.slug });
		expect(bake.ingredients[1].originalText).toBe('No such recipe');
		expect(bake.ingredients[1].refSlug).toBeUndefined();
	});

	it('leaves out what was left out, and gives back what it was given', async () => {
		const made = await post({ name: 'Pie', ingredients: ['2 apples'], steps: [{ text: 'Bake for 20 minutes', timerSeconds: null }] });
		expect(made.steps[0].timerSeconds).toBeNull();
		const again = await put(made.slug, await (one.GET(call(null, made.slug)) as Response).json());
		expect([again.ingredients, again.steps]).toEqual([made.ingredients, made.steps]);
		const renamed = await put(made.slug, { description: 'Good' });
		expect([renamed.description, renamed.ingredients]).toEqual(['Good', made.ingredients]);
	});

	it.each([[{ ingredients: '2 eggs' }], [{ ingredients: [7] }], [{ steps: [null] }], [['x']]])('turns %j down and keeps the recipe', async (body) => {
		const made = await post({ name: 'Kept', ingredients: ['2 eggs'], steps: ['Mix'] });
		await expect(put(made.slug, body)).rejects.toMatchObject({ status: 400 });
		expect(recipes.getRecipe(made.slug)!.ingredients).toHaveLength(1);
	});
});

describe('paging', () => {
	const read = (q: string) => recipes.pageFromParams(new URLSearchParams(q));
	it.each([['', 60, 0], ['limit=abc&offset=x', 60, 0], ['limit=-1&offset=-5', 60, 0], ['limit=5000', 200, 0], ['limit=1.5', 60, 0], ['limit=Infinity&offset=1e300', 60, 0], ['limit=&offset=', 60, 0], ['limit=10&offset=20', 10, 20]])(
		'%s', (q, limit, offset) => expect(read(q)).toEqual({ limit, offset })
	);
	it('never answers more than 200, or with an error', async () => {
		for (let i = 0; i < 210; i++) run("INSERT INTO recipes (id, slug, name, household_id) VALUES (?,?,?,'home')", `n${i}`, `n${i}`, `N${i}`);
		expect((await page('limit=-1')).items).toHaveLength(60);
		expect((await page('limit=abc')).items).toHaveLength(60);
		expect((await page('limit=9999')).items).toHaveLength(200);
		expect((await page(`offset=${Number.MAX_SAFE_INTEGER}`)).items).toEqual([]);
	});
});
