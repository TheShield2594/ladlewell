import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MealRule } from './mealplan';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const { setSetting } = await import('./settings');
const people = await import('./people');
const mealplan = await import('./mealplan');
const books = await import('./cookbooks');
const explore = await import('./explore');

run("INSERT INTO households (id, name) VALUES ('away', 'Away')");
const ana = auth.createUser('ana@x.test', 'Ana', 'password1', false, 'home', undefined, 'ana');
const cal = auth.createUser('cal@x.test', 'Cal', 'password1', false, 'home', undefined, 'cal');
const ben = auth.createUser('ben@x.test', 'Ben', 'password1', false, 'away', undefined, 'ben');
const boss = auth.createUser('boss@x.test', 'Boss', 'password1', true, 'away', undefined, 'boss');

/** The signed-in user as the app sees it, read fresh from the database. */
const me = (id: string) => {
	const r = get<Record<string, any>>('SELECT * FROM users WHERE id = ?', id)!;
	return { id, name: r.name, email: r.email, username: r.username, isAdmin: !!r.is_admin, householdId: r.household_id, locale: null, avatar: null, can: auth.permissionsOf(r as never) };
};

describe('permissions', () => {
	it('lets members organize and manage data as before, but not invite or manage the household', () => {
		expect(me(ana).can).toEqual({ invite: false, manage: true, organize: true, manageHousehold: false });
		expect(me(boss).can).toEqual({ invite: true, manage: true, organize: true, manageHousehold: true });
	});

	it('changes some permissions and leaves the rest', () => {
		auth.setPermissions(cal, { invite: true, organize: false });
		expect(me(cal).can).toEqual({ invite: true, manage: true, organize: false, manageHousehold: false });
	});

	it('lets admins edit anyone, and household managers only non-admins in their household', () => {
		const target = (id: string) => get<{ is_admin: number; household_id: string }>('SELECT is_admin, household_id FROM users WHERE id = ?', id)!;
		expect(auth.canEditPermissions(me(boss), target(ana))).toBe(true);
		expect(auth.canEditPermissions(me(ana), target(cal))).toBe(false);
		auth.setPermissions(ana, { manageHousehold: true });
		expect(auth.canEditPermissions(me(ana), target(cal))).toBe(true);
		expect(auth.canEditPermissions(me(ana), target(ben))).toBe(false);
		expect(auth.canEditPermissions(me(ana), target(boss))).toBe(false);
	});

	it('opens Household settings to inviters and managers, and the rest to admins only', () => {
		auth.setPermissions(cal, { invite: true });
		expect(auth.mayOpenSettings(me(cal), '/settings/household')).toBe(true);
		expect(auth.mayOpenSettings(me(cal), '/settings/site')).toBe(false);
		expect(auth.mayOpenSettings(me(ben), '/settings/household')).toBe(false);
		expect(auth.mayOpenSettings(me(ben), '/settings')).toBe(true);
		expect(auth.mayOpenSettings(me(boss), '/settings/backups')).toBe(true);
		expect(auth.mayOpenSettings(null, '/settings')).toBe(false);
	});
});

describe('sign-in lockout', () => {
	const policy = { attempts: 3, minutes: 15 };
	it('locks after the set number of wrong passwords in a row, for the set time', () => {
		const t0 = 1_000_000;
		expect(auth.recordFailedSignIn(ben, policy, t0)).toBeNull();
		expect(auth.recordFailedSignIn(ben, policy, t0)).toBeNull();
		expect(auth.recordFailedSignIn(ben, policy, t0)).toBe(t0 + 15 * 60_000);
		expect(auth.lockedUntil(ben, t0 + 60_000)).toBe(t0 + 15 * 60_000);
		expect(auth.lockedUntil(ben, t0 + 16 * 60_000)).toBeNull();
		// Once the lock runs out, counting starts over.
		expect(auth.recordFailedSignIn(ben, policy, t0 + 16 * 60_000)).toBeNull();
		expect(get<{ login_attempts: number }>('SELECT login_attempts FROM users WHERE id = ?', ben)!.login_attempts).toBe(1);
	});

	it('keeps a running lock when a late wrong password arrives', () => {
		const t0 = 5_000_000;
		auth.unlockUser(ben);
		for (let i = 0; i < 3; i++) auth.recordFailedSignIn(ben, policy, t0);
		expect(auth.recordFailedSignIn(ben, policy, t0 + 1000)).toBe(t0 + 15 * 60_000);
		expect(auth.lockedUntil(ben, t0 + 2000)).toBe(t0 + 15 * 60_000);
		auth.unlockUser(ben);
	});

	it('locks names without an account the same way, so a lock doesn’t reveal accounts', () => {
		const t0 = 7_000_000;
		expect(auth.recordUnknownFailure('Nobody@x.test', policy, t0)).toBeNull();
		expect(auth.recordUnknownFailure('nobody@x.test', policy, t0)).toBeNull();
		expect(auth.recordUnknownFailure('nobody@x.test', policy, t0)).toBe(t0 + 15 * 60_000);
		expect(auth.unknownLockedUntil('NOBODY@x.test', t0 + 1)).toBe(t0 + 15 * 60_000);
		expect(auth.unknownLockedUntil('nobody@x.test', t0 + 16 * 60_000)).toBeNull();
	});

	it('is cleared by an unlock (a good sign-in, a reset or an admin) and can be turned off', () => {
		const now = Date.now();
		for (let i = 0; i < 3; i++) auth.recordFailedSignIn(cal, policy, now);
		expect(auth.lockedUntil(cal)).not.toBeNull();
		auth.unlockUser(cal);
		expect(auth.lockedUntil(cal)).toBeNull();
		for (let i = 0; i < 10; i++) expect(auth.recordFailedSignIn(cal, { attempts: 0, minutes: 15 })).toBeNull();
		expect(auth.lockedUntil(cal)).toBeNull();
	});
});

describe('other people’s favorites', () => {
	const soup = recipes.saveRecipe({ name: 'Ana soup', ingredients: [], steps: [] }, { userId: ana });
	const pie = recipes.saveRecipe({ name: 'Cal pie', ingredients: [], steps: [] }, { userId: cal });
	recipes.setUserRecipe(cal, pie.id, { favorite: true, rating: 4 });
	recipes.setUserRecipe(ana, pie.id, { rating: 2 });
	recipes.setUserRecipe(ben, soup.id, { favorite: true });

	it('shows a household member’s favorites with their ratings', () => {
		const q = people.resolveFavorites(recipes.queryFromParams(new URLSearchParams({ favorites: 'CAL' })), me(ana));
		expect(q.person?.name).toBe('Cal');
		const res = recipes.listRecipes(ana, q);
		expect(res.items.map((r) => r.name)).toEqual(['Cal pie']);
		expect(res.items[0].rating).toBe(4);
		expect(people.ratingsOf(cal, me(ana).householdId)).toEqual([{ recipeId: pie.id, slug: pie.slug, name: 'Cal pie', rating: 4, favorite: true }]);
	});

	it('keeps other households’ favorites private, except from admins', () => {
		const q = people.resolveFavorites(recipes.queryFromParams(new URLSearchParams({ favorites: 'ben' })), me(ana));
		expect(q.person).toBeNull();
		expect(recipes.listRecipes(ana, q).total).toBe(0);
		expect(people.visiblePerson(me(boss), 'ben')?.id).toBe(ben);
		expect(people.householdPeople(me(ana)).map((p) => p.name)).toEqual(['Cal']);
	});

	it('shows no stars for a favorite they haven’t rated, even when others have', () => {
		const cake = recipes.saveRecipe({ name: 'Cal cake', ingredients: [], steps: [] }, { userId: cal });
		recipes.setUserRecipe(cal, cake.id, { favorite: true });
		recipes.setUserRecipe(ana, cake.id, { rating: 5 });
		const q = people.resolveFavorites(recipes.queryFromParams(new URLSearchParams({ favorites: 'cal' })), me(ana));
		expect(recipes.listRecipes(ana, q).items.find((r) => r.name === 'Cal cake')?.rating).toBeNull();
		expect(recipes.listRecipes(ana, { ids: [cake.id] }).items[0].rating).toBe(5);
	});

	it('still means your own favorites with favorites=1', () => {
		const q = people.resolveFavorites(recipes.queryFromParams(new URLSearchParams({ favorites: '1' })), me(cal));
		expect(q.person).toBeNull();
		expect(recipes.listRecipes(cal, q).items.map((r) => r.name).sort()).toEqual(['Cal cake', 'Cal pie']);
	});
});

describe('meal-plan rules', () => {
	const mk = (name: string, foods: string[], userId: string) =>
		recipes.saveRecipe({ name, ingredients: foods.map((food) => ({ food, quantity: 1, unit: null, note: null })), steps: [] }, { userId }).id;
	const nutty = mk('Nutty noodles', ['peanuts', 'noodles'], ana);
	const plain = mk('Plain noodles', ['noodles'], ana);
	const awayNoodles = mk('Away noodles', ['noodles'], ben);
	const addRule = (hid: string, rule: Partial<MealRule>) =>
		run('INSERT INTO meal_rules (id, household_id, day, meal, categories, tags, foods, exclude_foods, households) VALUES (?,?,?,?,?,?,?,?,?)',
			crypto.randomUUID(), hid, rule.day ?? null, rule.meal ?? null, '[]', '[]', JSON.stringify(rule.foods ?? []), JSON.stringify(rule.excludeFoods ?? []), JSON.stringify(rule.households ?? []));
	const picks = (hid: string) => new Set(Array.from({ length: 40 }, () => mealplan.pickRecipe('2030-01-07', 'lunch', hid)));

	it('picks recipes with a food, leaves out foods, and picks from chosen households', () => {
		addRule('home', { meal: 'lunch', foods: ['noodles'], excludeFoods: ['peanuts'], households: ['home'] });
		expect(picks('home')).toEqual(new Set([plain]));
		addRule('away', { meal: 'lunch', foods: ['Noodles'], households: ['away'] });
		expect(picks('away')).toEqual(new Set([awayNoodles]));
		expect(mealplan.mealRules('home')[0]).toMatchObject({ foods: ['noodles'], excludeFoods: ['peanuts'], households: ['home'] });
		expect(nutty).toBeTruthy();
	});

	it('keeps a food whose name has a comma whole', () => {
		expect(mealplan.splitFoods(['beans, baked, rice', 'nuts'], ['Beans, baked'])).toEqual(['beans, baked', 'rice', 'nuts']);
		expect(mealplan.splitFoods([' , salt ,'], [])).toEqual(['salt']);
	});

	it('needs something to pick by', () => {
		expect(mealplan.ruleIsEmpty({ categories: [], tags: [], foods: [], excludeFoods: [], households: [] })).toBe(true);
		expect(mealplan.ruleIsEmpty({ categories: [], tags: [], foods: [], excludeFoods: ['nuts'], households: [] })).toBe(false);
	});
});

describe('household cookbooks', () => {
	const shared = books.saveCookbook({ name: 'Everyone', description: '', filter: {} });
	const homeOnly = books.saveCookbook({ name: 'Home only', description: '', filter: {}, householdId: 'home' });

	it('shows a household’s cookbooks to it, shared ones to all, and any to admins by address', () => {
		const seen = (id: string) => books.cookbooks(me(id)).map((c) => c.slug).filter((s) => s === shared || s === homeOnly);
		expect(seen(ana)).toEqual([shared, homeOnly]);
		expect(seen(ben)).toEqual([shared]);
		expect(books.cookbook(homeOnly, me(ben))).toBeNull();
		expect(books.cookbook(homeOnly, me(boss))?.householdId).toBe('home');
	});

	it('only lets people put a cookbook in their own household', () => {
		const f = new FormData();
		f.set('household', 'away');
		expect(books.readHousehold(f, me(ana))).toBe('home');
		expect(books.readHousehold(f, me(boss))).toBe('away');
		f.set('household', '');
		expect(books.readHousehold(f, me(ana))).toBeNull();
	});
});

describe('explore pages', () => {
	const sub = recipes.saveRecipe({ name: 'Secret sauce', ingredients: [], steps: [], tags: ['private-tag'] }, { userId: ana });
	const pub = recipes.saveRecipe(
		{ name: 'Open tart', description: 'Flaky', ingredients: [{ food: 'flour', quantity: 200, unit: 'g', note: null }, { refSlug: sub.slug, quantity: 1, unit: null, food: 'sauce', note: null }], steps: [{ text: 'Bake' }], tags: ['shared-tag'], extras: { secret: 'x' } },
		{ userId: ana }
	);
	recipes.applySwitches(pub.id, { public: true });
	recipes.setUserRecipe(ana, pub.id, { favorite: true, rating: 5 });
	const pubBook = books.saveCookbook({ name: 'Open book', description: '', filter: {}, public: true });
	const favBook = books.saveCookbook({ name: 'Ana favs', description: '', filter: { favorites: true }, public: true });
	books.saveCookbook({ name: 'Closed book', description: '', filter: {} });

	it('shows nothing until an admin turns it on', () => {
		setSetting('publicExplore', false);
		expect(explore.exploreRecipes(new URLSearchParams())).toBeNull();
		expect(explore.exploreRecipe(pub.slug)).toBeNull();
		expect(explore.exploreCookbooks()).toBeNull();
		expect(explore.exploreCookbook(pubBook, new URLSearchParams())).toBeNull();
		setSetting('publicExplore', true);
	});

	it('lists and searches only public recipes, without anyone’s rating or favorite', () => {
		const res = explore.exploreRecipes(new URLSearchParams())!;
		expect(res.items.map((r) => r.name)).toEqual(['Open tart']);
		expect(res.items[0]).toMatchObject({ rating: null, favorite: false });
		expect(explore.exploreRecipes(new URLSearchParams({ q: 'secret' }))!.total).toBe(0);
		expect(explore.exploreRecipes(new URLSearchParams({ q: 'tart' }))!.total).toBe(1);
		const tags = explore.exploreTerms()!.tags.map((t) => t.slug);
		expect(tags).toContain('shared-tag');
		expect(tags).not.toContain('private-tag');
	});

	it('shows a public recipe without who made it, its settings, extras or links to private recipes', () => {
		expect(explore.exploreRecipe(sub.slug)).toBeNull();
		const r = explore.exploreRecipe(pub.slug)!;
		expect(r.name).toBe('Open tart');
		const keys = Object.keys(r);
		for (const k of ['id', 'createdBy', 'householdId', 'settings', 'extras', 'rating', 'favorite', 'lastMade', 'importSource']) expect(keys).not.toContain(k);
		expect(r.ingredients[1].refSlug).toBeUndefined();
		expect(r.ingredients[1]).toMatchObject({ food: 'sauce' });
		expect(r.ingredients[1].refName).toBeUndefined();
		recipes.applySwitches(sub.id, { public: true });
		expect(explore.exploreRecipe(pub.slug)!.ingredients[1].refSlug).toBe(sub.slug);
		recipes.applySwitches(sub.id, { public: false });
	});

	it('keeps a cookbook’s “match everything” mode', () => {
		const both = recipes.saveRecipe({ name: 'Both tags', ingredients: [], steps: [], tags: ['aa', 'bb'] }, { userId: ana });
		const one = recipes.saveRecipe({ name: 'One tag', ingredients: [], steps: [], tags: ['aa'] }, { userId: ana });
		recipes.applySwitches(both.id, { public: true });
		recipes.applySwitches(one.id, { public: true });
		const slug = books.saveCookbook({ name: 'Needs both', description: '', filter: { tags: ['aa', 'bb'], requireAll: true }, public: true });
		expect(explore.exploreCookbook(slug, new URLSearchParams())!.results.items.map((r) => r.name)).toEqual(['Both tags']);
		recipes.applySwitches(both.id, { public: false });
		recipes.applySwitches(one.id, { public: false });
		run('DELETE FROM cookbooks WHERE slug = ?', slug);
	});

	it('lists only public cookbooks, with only their public recipes, and never someone’s favorites', () => {
		expect(explore.exploreCookbooks()!.map((c) => c.slug)).toEqual([pubBook, favBook]);
		expect(explore.exploreCookbook(pubBook, new URLSearchParams())!.results.items.map((r) => r.name)).toEqual(['Open tart']);
		expect(explore.exploreCookbook(favBook, new URLSearchParams())!.results.total).toBe(0);
		expect(explore.exploreCookbook('closed-book', new URLSearchParams())).toBeNull();
		expect(explore.exploreCookbooks()!.find((c) => c.slug === favBook)).toMatchObject({ total: 0, covers: [] });
		expect(explore.pageNumber(new URLSearchParams({ page: 'Infinity' }))).toBe(1);
		expect(explore.pageNumber(new URLSearchParams({ page: '1e309' }))).toBe(1);
		expect(explore.pageNumber(new URLSearchParams({ page: '3' }))).toBe(3);
	});
});
