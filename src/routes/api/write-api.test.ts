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
const lists = await import('./lists/+server');
const list = await import('./lists/[id]/+server');
const listRecipes = await import('./lists/[id]/recipes/+server');
const pantry = await import('./pantry/+server');
const pantryItem = await import('./pantry/[id]/+server');
const plan = await import('./mealplans/+server');
const planned = await import('./mealplans/[id]/+server');
const rating = await import('./recipes/[slug]/rating/+server');
const journal = await import('./recipes/[slug]/journal/+server');
const entry = await import('./journal/[id]/+server');
const books = await import('./cookbooks/+server');
const book = await import('./cookbooks/[slug]/+server');

run("INSERT INTO households (id, name) VALUES ('away', 'Away')");
const person = (name: string, householdId: string) => ({ id: auth.createUser(`${name}@x.test`, name, 'password1', false, householdId), name, householdId, isAdmin: false, can: { manage: false } });
const ana = person('Ana', 'home'), ben = person('Ben', 'away');
const pie = recipes.saveRecipe({ name: 'Pie', ingredients: [{ quantity: 2, food: 'apple' }], steps: [] }, { userId: ana.id });

type Handler = (e: never) => Response | Promise<Response>;
/** Call a route as someone, and read what it answers. A refusal comes back as its status. */
async function call(h: Handler, params: object, body?: unknown, user = ana, query = '') {
	try {
		const r = await h({
			params, url: new URL(`http://x.test/${query}`), locals: { user, locale: 'en' },
			request: new Request('http://x.test/', { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
		} as never);
		return r.status === 204 ? 204 : await r.json();
	} catch (e) {
		return (e as { status: number }).status ?? Promise.reject(e);
	}
}

describe('lists', () => {
	it('are made, renamed, filled from a recipe and deleted', async () => {
		const { id } = await call(lists.POST, {}, { name: ' Party ' });
		expect(await call(list.PUT, { id }, { name: 'Picnic' })).toEqual({ id, name: 'Picnic' });
		expect(await call(listRecipes.POST, { id }, { recipe: pie.slug, scale: 2 })).toEqual({ items: 1 });
		expect(await call(list.GET, { id })).toMatchObject({ name: 'Picnic', items: [{ food: 'apple', quantity: 4 }] });
		expect(await call(list.PUT, { id }, { name: 'Mine' }, ben)).toBe(404);
		expect(await call(listRecipes.POST, { id }, { recipe: pie.slug }, ben)).toBe(404);
		expect(await call(list.DELETE, { id }, undefined, ben)).toBe(404);
		expect(await call(list.DELETE, { id })).toBe(204);
		expect(await call(list.GET, { id })).toBe(404);
	});
	it('need a name, and a recipe there is', async () => {
		for (const b of [{}, { name: ' ' }, { name: 7 }, [], 'x']) expect(await call(lists.POST, {}, b)).toBe(400);
		const { id } = await call(lists.POST, {}, { name: 'L' });
		expect(await call(listRecipes.POST, { id }, {})).toBe(400);
		expect(await call(listRecipes.POST, { id }, { recipe: 'nope' })).toBe(404);
		expect(await call(listRecipes.POST, { id }, { recipe: pie.slug, scale: -1 })).toBe(400);
	});
});

describe('pantry items', () => {
	it('change only in what was sent, and go', async () => {
		const { id } = await call(pantry.POST, {}, { food: 'rice', quantity: 2, unit: 'kg', location: 'Cupboard', expiresOn: '2027-01-01' });
		expect(await call(pantryItem.PUT, { id }, { quantity: 1.5, expiresOn: null })).toEqual({ id, food: 'rice', quantity: 1.5, unit: 'kg', minimumQuantity: null, location: 'Cupboard', expiresOn: null, note: null });
		expect(await call(pantryItem.PUT, { id }, { quantity: null, location: null, minimumQuantity: 1 })).toMatchObject({ quantity: null, location: null, minimumQuantity: 1 });
		for (const b of [{ quantity: -1 }, { quantity: '2' }, { food: '' }, { expiresOn: '2027-02-30' }]) expect(await call(pantryItem.PUT, { id }, b)).toBe(400);
		expect(await call(pantryItem.PUT, { id }, { quantity: 9 }, ben)).toBe(404);
		expect(await call(pantryItem.DELETE, { id }, undefined, ben)).toBe(404);
		expect(await call(pantryItem.DELETE, { id })).toBe(204);
		expect(await call(pantryItem.DELETE, { id })).toBe(404);
	});
});

describe('planned meals', () => {
	it('move and change', async () => {
		const { id } = await call(plan.POST, {}, { date: '2026-12-24', meal: 'dinner', recipe: pie.slug, note: 'Bake early' });
		expect(await call(planned.PUT, { id }, { date: '2026-12-25', scale: 3 })).toMatchObject({ date: '2026-12-25', meal: 'dinner', scale: 3, note: 'Bake early', recipe: 'pie' });
		expect(await call(planned.PUT, { id }, { meal: 'dessert', note: '', title: 'Not shown' })).toMatchObject({ meal: 'dessert', note: '', title: '', recipe: 'pie' });
		for (const b of [{ date: 'soon' }, { meal: 'brunch' }, { scale: 0 }]) expect(await call(planned.PUT, { id }, b)).toBe(400);
		expect(await call(planned.PUT, { id }, { note: 'x' }, ben)).toBe(404);
	});
});

describe('ratings and favorites', () => {
	it('are one’s own, set together or apart', async () => {
		const slug = pie.slug;
		expect(await call(rating.PUT, { slug }, { rating: 4.5 })).toEqual({ rating: 4.5, favorite: false });
		expect(await call(rating.PUT, { slug }, { favorite: true })).toEqual({ rating: 4.5, favorite: true });
		expect(await call(rating.PUT, { slug }, { rating: null })).toEqual({ rating: null, favorite: true });
		for (const b of [{ rating: 6 }, { rating: 0 }, { rating: '5' }, { favorite: 1 }]) expect(await call(rating.PUT, { slug }, b)).toBe(400);
		expect(await call(rating.PUT, { slug: 'nope' }, { rating: 1 })).toBe(404);
	});
});

describe('the journal', () => {
	it('is written, changed and cleared by whoever wrote it', async () => {
		const slug = pie.slug;
		const { id } = await call(journal.POST, { slug }, { body: 'Less sugar', day: '2026-01-02' });
		const { id: said } = await call(journal.POST, { slug }, { kind: 'comment', body: 'Lovely' });
		expect(await call(journal.GET, { slug })).toMatchObject([{ id: said, kind: 'comment', who: 'Ana' }, { id, kind: 'made', body: 'Less sugar', at: '2026-01-02T12:00:00Z', canChange: true }]);
		expect(await call(entry.PUT, { id }, { body: 'More sugar', day: '2026-01-03' })).toBe(204);
		expect((await call(journal.GET, { slug }))[1]).toMatchObject({ body: 'More sugar', at: '2026-01-03T12:00:00Z' });
		expect(await call(entry.PUT, { id }, { body: 'x' }, ben)).toBe(404);
		expect(await call(entry.DELETE, { id }, undefined, ben)).toBe(404);
		expect(await call(entry.DELETE, { id })).toBe(204);
		for (const b of [{ kind: 'note', body: 'x' }, { kind: 'comment' }, { day: '2026-13-01' }]) expect(await call(journal.POST, { slug }, b)).toBe(400);
		recipes.applySwitches(pie.id, { disableComments: true });
		expect(await call(journal.POST, { slug }, { kind: 'comment', body: 'x' })).toBe(403);
		expect(await call(journal.GET, { slug })).toEqual([]);
	});
});

describe('cookbooks', () => {
	it('are made, changed and deleted by those who see them', async () => {
		const made = await call(books.POST, {}, { name: 'Weeknights', filter: { tags: ['quick'], maxMinutes: 30, bogus: 1 }, householdId: 'home' });
		expect(made).toMatchObject({ slug: 'weeknights', householdId: 'home', public: false, filter: { tags: ['quick'], maxMinutes: 30 } });
		expect(made.filter.bogus).toBeUndefined();
		expect(await call(book.PUT, { slug: 'weeknights' }, { name: 'Fast', public: true })).toMatchObject({ id: made.id, slug: 'fast', householdId: 'home', public: true, filter: { maxMinutes: 30 } });
		for (const h of [book.GET, book.DELETE]) expect(await call(h, { slug: 'fast' }, undefined, ben)).toBe(404);
		expect(await call(book.PUT, { slug: 'fast' }, { name: 'x' }, ben)).toBe(404);
		for (const b of [{}, { name: 'x', filter: [] }, { name: 'x', public: 'yes' }]) expect(await call(books.POST, {}, b)).toBe(400);
		// Someone who isn't an admin can't hand a cookbook to another household.
		expect(await call(books.POST, {}, { name: 'Gift', householdId: 'away' })).toMatchObject({ householdId: 'home' });
		expect(await call(book.DELETE, { slug: 'fast' })).toBe(204);
		expect((await call(books.GET, {})).map((b: { slug: string }) => b.slug)).toEqual(['gift']);
	});
});
