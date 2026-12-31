import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all, get, run } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const books = await import('./cookbooks');
const plan = await import('./mealplan');
const shopping = await import('./shopping');
const journal = await import('./journal');
const foods = await import('./foods');
const pantry = await import('./pantry');
const ai = await import('./ai');
const webhooks = await import('./webhooks');
const { householdPreferences, setHouseholdPreferences } = await import('./households');
const { mealPlanFeed } = await import('./ical');
const { applyBundle, persistImportedRecipe, startImport } = await import('./importers');
const { publicRecipe, exploreCookbooks } = await import('./explore');
const { setSetting } = await import('./settings');

run("INSERT INTO households (id, name) VALUES ('next', 'Next door')");
const ana = auth.createUser('ana@x.test', 'Ana', 'password1', true, 'home');
const bo = auth.createUser('bo@x.test', 'Bo', 'password1', false, 'home');
const ned = auth.createUser('ned@x.test', 'Ned', 'password1', false, 'next');
const as = (id: string) => auth.userFromSession(auth.startSession(id, { set: () => {} } as never, false))!;
const share = (on: boolean) => {
	setHouseholdPreferences('next', { ...householdPreferences('next'), separateLibrary: !on });
	foods.invalidate();
};
const day = '2030-05-06';
const actions = async (path: string) => (await import(path)).actions as Record<string, (e: never) => Promise<unknown>>;
const post = (user: string, fields: Record<string, string>, params = {}) => {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return { request: new Request('http://x.test/', { method: 'POST', body }), url: new URL('http://x.test/'), params, locals: { user: as(user), locale: 'en' } } as never;
};
/** The status an action ends with, thrown or given back. */
const status = async (p: Promise<unknown>) => p.then((r) => (r as { status?: number } | undefined)?.status ?? 200, (e) => (e as { status: number }).status);

afterEach(() => share(true));

describe('a recipe whose household goes on its own', () => {
	const sauce = recipes.saveRecipe({ name: 'Peanut sauce', ingredients: [{ food: 'peanuts', quantity: 100, unit: 'g' }], steps: [] }, { userId: ned });
	const dish = recipes.saveRecipe({ name: 'Noodles', ingredients: [{ food: 'noodles' }, { note: 'a spoonful', refSlug: sauce.slug }], steps: [] }, { userId: ana });

	it('leaves the plan, the calendar, lists and webhooks of the others', () => {
		plan.addMeal('home', ana, { date: day, meal: 'dinner', recipeId: sauce.id });
		const id = plan.addMeal('home', ana, { date: day, meal: 'lunch', recipeId: null, title: 'Leftovers' });
		const list = shopping.createList('home', 'Shop');
		shopping.addRecipeToList(list, sauce.id);
		const seen = () => JSON.stringify([plan.planEntries('home', day, day), mealPlanFeed('home', 'http://x'), webhooks.todaysMeals('home', day), shopping.listItems(list).map((i) => i.recipe_name), shopping.listRecipeRefs(list)]);
		expect(seen().match(/Peanut sauce/g)).toHaveLength(5);
		share(false);
		expect(seen()).not.toContain('Peanut');
		expect(plan.planEntries('home', day, day).map((m) => m.id)).toEqual([id]);
		const week = shopping.createList('home', 'Week');
		expect(plan.addWeekToList('home', week, day)).toMatchObject({ items: 0, recipes: 0 });
		expect(shopping.listItems(week)).toEqual([]);
	});

	it('is no longer named or read by the recipes that use it', () => {
		const seen = () => recipes.getRecipe(dish.id, ana)!;
		expect(seen().ingredients[1]).toMatchObject({ refName: 'Peanut sauce' });
		expect(seen().allergens).toContain('peanuts');
		share(false);
		expect(JSON.stringify(seen())).not.toMatch(/peanut/i);
		expect(JSON.stringify(publicRecipe(recipes.getRecipe(dish.id)!))).not.toMatch(/peanut/i);
		// It keeps the link: shared again, it's back.
		share(true);
		expect(seen().ingredients[1]).toMatchObject({ refSlug: sauce.slug });
	});

	it('leaves the timeline of the others', () => {
		journal.markMade({ id: sauce.id, slug: sauce.slug }, { id: bo, name: 'Bo' });
		const names = () => journal.householdTimeline('home', as(bo)).items.map((i) => i.recipe.name);
		expect(names()).toContain('Peanut sauce');
		share(false);
		expect(names()).not.toContain('Peanut sauce');
	});

	it('stays its household’s to change when its maker moves out', () => {
		const r = { settings: {}, createdBy: bo, householdId: 'next' };
		expect(recipes.canEdit(r, as(bo))).toBe(true);
		setHouseholdPreferences('next', { ...householdPreferences('next'), lockOtherHouseholds: true });
		expect([recipes.canEdit(r, as(bo)), recipes.canEdit(r, as(ana)), recipes.canEdit(r, as(ned))]).toEqual([false, true, true]);
		setHouseholdPreferences('next', { ...householdPreferences('next'), lockOtherHouseholds: false });
	});
});

describe('what every household uses', () => {
	it('is changed only by who may: food records', () => {
		const teach = (food: string, by: string) => {
			recipes.saveRecipe({ name: 'R', ingredients: [{ food, foodSubstitutes: ['x'] }], steps: [] }, { userId: by });
			return foods.foodRecord(food)?.substitutes ?? [];
		};
		expect(teach('f1', bo)).toEqual(['x']);
		auth.setPermissions(bo, { manage: false });
		expect(teach('f2', bo)).toEqual([]);
		auth.setPermissions(bo, { manage: true });
		share(false);
		expect(teach('f3', bo)).toEqual([]);
		expect(teach('f4', ana)).toEqual(['x']);
	});

	it('is changed only by who may: Organize', async () => {
		const { food } = await actions('../../routes/(app)/organize/+page.server');
		const save = (by: string) => status(food(post(by, { name: 'leek', plural: 'leeks', aliases: '', substitutes: '' })));
		expect(await save(bo)).toBe(200);
		share(false);
		expect([await save(bo), await save(ana)]).toEqual([403, 200]);
	});

	it('is changed only by who may: shared cookbooks', async () => {
		const page = await actions('../../routes/(app)/cookbooks/[slug]/+page.server');
		const { saveCookbookBody } = await import('./api-cookbook');
		const make = (name: string, by: string | null) => books.cookbook(books.saveCookbook({ name, description: '', filter: {} }, by), as(ana))!;
		const ours = make('Ours', 'home');
		const old = make('Old', null);
		const may = (id: string) => [bo, ned, ana].map((u) => books.mayChangeCookbook(id, as(u)));
		expect([may(ours.id), may(old.id)]).toEqual([[true, false, true], [false, false, true]]);
		expect(() => saveCookbookBody({ name: 'Mine' }, as(ned), ours)).toThrow();
		expect(await status(page.delete(post(ned, {}, { slug: 'ours' })))).toBe(403);
		expect(await status(page.save(post(ned, { name: 'Mine', household: 'next' }, { slug: 'ours' })))).toBe(403);
		expect(await status(page.delete(post(bo, {}, { slug: 'ours' })))).toBe(303);
	});

	it('leaves someone’s second step to admins', async () => {
		const { twoFactorOff } = await actions('../../routes/(app)/settings/household/+page.server');
		const kid = auth.createUser('kid@x.test', 'Kid', 'password1');
		auth.setPermissions(bo, { manageHousehold: true });
		expect([await status(twoFactorOff(post(bo, { id: kid }))), await status(twoFactorOff(post(ana, { id: kid })))]).toEqual([403, 200]);
	});
});

describe('an import', () => {
	const ctx = { source: 'test', userId: bo, duplicates: 'skip' as const };
	it('keeps ratings in range and says who brought others’ words', async () => {
		const save = (externalId: string, rating: number) => persistImportedRecipe({ externalId, rating, draft: { name: externalId, ingredients: [], steps: [] }, journal: [{ kind: 'comment', subject: 'Ana', body: 'Lovely', at: null, byOther: true }] }, ctx);
		const { id } = await save('a', 900);
		await save('b', -3);
		expect(all('SELECT rating FROM user_recipes WHERE user_id = ? ORDER BY rowid', bo)).toEqual([{ rating: 5 }]);
		expect(journal.recipeJournal(id, as(ana))[0]).toMatchObject({ subject: 'Ana', who: null, importedBy: 'Bo' });
	});

	it('is told only to its own household', async () => {
		const heard: string[] = [];
		const spy = vi.spyOn(await import('./outbound'), 'postJson').mockImplementation(async (url) => (heard.push(String(url)), { ok: true, status: 200, body: '' }));
		for (const h of ['home', 'next']) webhooks.saveWebhook({ name: h, url: `https://${h}.test/`, events: ['import.finished'], daily: '', householdId: h });
		const id = startImport(() => ({ source: 'test', recipes: [] }), 'test', bo, { duplicates: 'skip', includeMealPlan: false, includePantry: false, includeShopping: false });
		await vi.waitFor(() => expect(get('SELECT status FROM imports WHERE id = ?', id)).toEqual({ status: 'done' }));
		await vi.waitFor(() => expect(heard).toEqual(['https://home.test/']));
		spy.mockRestore();
	});

	it('of a great many lists and cookbooks of one name ends', async () => {
		const start = Date.now();
		run("INSERT INTO imports (id, source, created_by) VALUES ('many', 'test', ?)", bo);
		const many = <T>(make: (i: number) => T) => Array.from({ length: 20_000 }, (_, i) => make(i));
		await applyBundle('many', {
			source: 'ladlewell', recipes: [],
			extras: async () => ({ shoppingLists: many((i) => ({ name: 'L', items: [{ food: `f${i}`, quantity: 1, unit: null, note: null, checked: false, aisle: null }] })), cookbooks: many((i) => ({ name: 'C', description: '', filter: { q: `${i}` }, shared: false })) })
		}, bo, { duplicates: 'skip', includeMealPlan: false, includePantry: false, includeShopping: true }, { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 });
		expect(get("SELECT count(*) AS n FROM shopping_lists WHERE name = 'L'")).toEqual({ n: 500 });
		expect(get("SELECT count(*) AS n FROM cookbooks WHERE name = 'C'")).toEqual({ n: 500 });
		expect(Date.now() - start).toBeLessThan(4000);
	});
});

describe('large kitchens', () => {
	it('put a long list in the pantry, and a long recipe on a list, without comparing all with all', () => {
		run("INSERT INTO households (id, name) VALUES ('big', 'Big')");
		const start = Date.now();
		const list = shopping.createList('big', 'All');
		const lines = (of: string) => Array.from({ length: 1000 }, (_, i) => ({ food: `${of} ${i}`, quantity: 1, unit: 'g' }));
		const { id } = recipes.saveRecipe({ name: 'Everything', ingredients: lines('thing'), steps: [] }, { userId: ana });
		// Enough for it to take ten times as long if each were compared with all.
		const others = ['a', 'b', 'c'].map((of) => recipes.saveRecipe({ name: of, ingredients: lines(of), steps: [] }, { userId: ana }).id);
		for (let i = 0; i < 3; i++) for (const r of [id, ...others]) shopping.addRecipeToList(list, r);
		expect(shopping.listItems(list).map((i) => i.quantity).every((q) => q === 3)).toBe(true);
		run('UPDATE shopping_items SET checked = 1 WHERE list_id = ?', list);
		expect(pantry.putAway('big', list)).toBe(4000);
		for (const r of [id, ...others]) shopping.addRecipeToList(list, r);
		run('UPDATE shopping_items SET checked = 1 WHERE list_id = ?', list);
		pantry.putAway('big', list);
		expect(all("SELECT quantity FROM pantry_items WHERE household_id = 'big'").every((r) => (r as { quantity: number }).quantity === 4)).toBe(true);
		expect(pantry.recipeIdeas('big', Array.from({ length: 50_000 }, (_, i) => `x${i}`), { picked: false, owned: [], hideMissing: false }).map((r) => r.slug)).toContain('everything');
		expect(Date.now() - start).toBeLessThan(4000);
	});

	it('keep a cookbook’s filter to what a query takes, one saved before included', () => {
		const tags = Array.from({ length: 2000 }, (_, i) => `t${i}`);
		books.saveCookbook({ name: 'Huge', description: '', filter: { tags }, public: true }, 'home');
		const c = books.cookbooks().find((b) => b.name === 'Huge')!;
		expect(c.filter.tags).toHaveLength(30);
		expect(recipes.listRecipes(ana, books.toQuery(c.filter)).total).toBe(0);
		setSetting('publicExplore', true);
		expect(exploreCookbooks()).toHaveLength(1);
	});

	it('keep comments to the length editing does', () => {
		const { id } = recipes.saveRecipe({ name: 'C', ingredients: [], steps: [] }, { userId: ana });
		journal.addEntry(id, ana, 'comment', 'Ana', 'x'.repeat(9000));
		expect(journal.recipeJournal(id, as(ana))[0].body).toHaveLength(4000);
	});
});

describe('AI', () => {
	it('says little of the provider to members, and is asked only so often', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const fails = async () => { throw new ai.ProviderError('Local said 500: secret'); };
		await expect(ai.forPerson(bo, 'en', fails)).rejects.toThrow('The AI service didn’t answer');
		await expect(ai.forPerson(ana, 'en', fails)).rejects.toThrow('secret');
		await expect(ai.forPerson(bo, 'en', async () => { throw new Error('No recipe in it'); })).rejects.toThrow('No recipe');
		for (let i = 0; i < 98; i++) await ai.forPerson(bo, 'en', async () => 1);
		await expect(ai.forPerson(bo, 'en', async () => 1)).rejects.toBeInstanceOf(ai.AskedTooMuch);
		warn.mockRestore();
	});
});

describe('the calendar', () => {
	it('has no line a name made', () => {
		plan.addMeal('home', ana, { date: day, meal: 'dinner', recipeId: null, title: 'Pie\rURL:https://evil.test\u0007' });
		const feed = mealPlanFeed('home', 'http://x');
		expect(feed).toContain('Pie\\nURL:');
		expect(feed.replace(/\r\n/g, '')).not.toMatch(/\p{Cc}/u);
	});
});
