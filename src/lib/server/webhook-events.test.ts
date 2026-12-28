import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const sent: { event: string; data: Record<string, unknown> }[] = [];
vi.mock('./outbound', async (real) => ({ ...(await real<object>()), postJson: async (_url: string, body: never) => (sent.push(body), { ok: true, status: 200, body: '' }) }));
vi.mock('./importers/video', () => ({
	importFromUrl: async (url: string) => {
		if (url.includes('nothing')) throw new Error('No recipe there');
		return { draft: { name: 'Linked', ingredients: [], steps: [] }, imageUrl: null };
	}
}));
const { run } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const plan = await import('./mealplan');
const shopping = await import('./shopping');
const pantry = await import('./pantry');
const { EVENTS, saveWebhook } = await import('./webhooks');
const newPage = await import('../../routes/(app)/r/new/+page.server');
const api = await import('../../routes/api/recipes/+server');
const listPage = await import('../../routes/(app)/lists/[id]/+page.server');

const cook = auth.createUser('cook@x.test', 'Cook', 'password1');
const locals = { user: auth.userFromSession(auth.startSession(cook, { set() {} } as never, false))!, locale: 'en' };
saveWebhook({ name: 'Bot', url: 'https://hooks.example/x', events: Object.keys(EVENTS), daily: null, householdId: 'home' });
beforeEach(() => void (sent.length = 0));
const households = await import('./households');
const journal = await import('./journal');
const names = () => sent.map((s) => s.event);

describe('a recipe from a link', () => {
	const inApp = (url: string) => (newPage.actions.url as (e: unknown) => Promise<unknown>)({ request: new Request('http://x/r/new', { method: 'POST', body: new URLSearchParams({ url }) }), locals });
	const byApi = (body: object) => (api.POST as (e: unknown) => Promise<Response>)({ request: new Request('http://x/api/recipes', { method: 'POST', body: JSON.stringify(body) }), locals });

	it('is announced once, from the app and from the API', async () => {
		await expect(inApp('https://a.test/soup')).rejects.toMatchObject({ status: 303, location: '/r/linked?imported=1' });
		expect(sent).toMatchObject([{ event: 'recipe.created', data: { slug: 'linked', name: 'Linked' } }]);
		expect((await byApi({ url: 'https://a.test/stew' })).status).toBe(201);
		expect((await byApi({ name: 'Typed' })).status).toBe(201);
		expect(names()).toEqual(['recipe.created', 'recipe.created', 'recipe.created']);
	});

	it('says what went wrong, and announces nothing, when there is none', async () => {
		expect(await inApp('https://a.test/nothing')).toMatchObject({ status: 422, data: { error: 'No recipe there' } });
		await expect(byApi({ url: 'https://a.test/nothing' })).rejects.toMatchObject({ status: 422 });
		expect(sent).toEqual([]);
	});
});

describe('a shopping list', () => {
	it('announces each thing done to it once, and only what changed it', async () => {
		const list = shopping.createList('home', 'Week');
		const soup = recipes.saveRecipe({ name: 'Soup', ingredients: [{ food: 'leek' }, { food: 'potato' }], steps: [] }, { userId: cook }).id;
		const act = (name: keyof typeof listPage.actions, form = {}) =>
			(listPage.actions[name] as (e: unknown) => Promise<unknown>)({ request: new Request('http://x/', { method: 'POST', body: new URLSearchParams(form) }), params: { id: list }, locals });
		plan.addMeal('home', cook, { date: '2030-01-01', meal: 'dinner', recipeId: soup });
		plan.addMeal('home', cook, { date: '2030-01-02', meal: 'dinner', recipeId: soup });
		pantry.addPantryItem('home', { food: 'rice', quantity: 0 });
		const events = async (what: () => unknown) => { sent.length = 0; await what(); return sent.map((s) => [s.event, s.data.list === list, s.data.changes]); };
		const changed = (n: number) => [['shopping.updated', true, n]];
		expect(await events(() => shopping.addRecipeToList(list, soup))).toEqual(changed(2));
		expect(await events(() => plan.addWeekToList('home', list, '2030-01-01'))).toEqual(changed(4));
		expect(await events(() => pantry.restock('home', list))).toEqual(changed(1));
		expect(await events(() => pantry.restock('home', list))).toEqual([]);
		expect(await events(() => act('removeRecipe', { recipe: soup }))).toEqual(changed(2));
		expect(await events(() => act('putAway'))).toEqual([]);
		run('UPDATE shopping_items SET checked = 1 WHERE list_id = ?', list);
		expect(await events(() => act('putAway'))).toEqual(changed(1));
		expect(await events(() => act('rename', { name: 'Week' }))).toEqual([]);
		expect(await events(() => act('rename', { name: 'Market' }))).toEqual(changed(1));
		expect(await events(() => act('order', { order: '["Bakery"]' }))).toEqual(changed(1));
		expect(await events(() => act('order', { order: '["Bakery"]' }))).toEqual([]);
	});
});

describe('a recipe in a separate library', () => {
	it('is announced to its own household only', async () => {
		const flat = households.addHousehold('Flat');
		const eve = auth.createUser('eve@x.test', 'Eve', 'password1');
		run('UPDATE users SET household_id = ? WHERE id = ?', flat, eve);
		const all = () => {
			const { id, slug } = recipes.saveRecipe({ name: 'Secret', ingredients: [], steps: [] }, { userId: eve });
			journal.markMade({ id, slug }, { id: eve, name: 'Eve' });
			recipes.trashRecipe(id, eve);
			recipes.restoreRecipe(id);
			recipes.purgeRecipe(id);
		};
		// The bot is the other household's.
		all();
		expect(names()).toEqual(['recipe.made', 'recipe.deleted', 'recipe.created', 'recipe.deleted']);
		households.setHouseholdPreferences(flat, { ...households.householdPreferences(flat), separateLibrary: true });
		sent.length = 0;
		all();
		expect(sent).toEqual([]);
		saveWebhook({ name: 'Own', url: 'https://hooks.example/y', events: ['recipe.made'], daily: null, householdId: flat });
		all();
		expect(names()).toEqual(['recipe.made']);
	});
});
