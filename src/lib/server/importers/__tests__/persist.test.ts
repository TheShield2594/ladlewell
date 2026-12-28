import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all, get, run, IMAGE_DIR } = await import('../../db');
const { applySwitches, setUserRecipe } = await import('../../recipes');
const journal = await import('../../journal');
const auth = await import('../../auth');
const { applyBundle, persistImportedRecipe } = await import('../index');
const { csv, tandoor } = await import('../others');
const { copyMeThat } = await import('../more');
const { unzip } = await import('../zip');
type ImportedRecipe = import('../types').ImportedRecipe;
type ImportItem = import('../types').ImportItem;

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 9, 9]);
const user = auth.createUser('cook@x.test', 'Cook', 'password1');
const ctx = { source: 'paprika', userId: user, duplicates: 'update' as const };
const recipe = (externalId: string, more: Partial<ImportedRecipe> = {}): ImportedRecipe => ({
	externalId, draft: { name: `Recipe ${externalId}`, ingredients: [{ food: 'onion' }], steps: [{ text: 'Cook.' }] }, ...more
});
const images = () => readdirSync(IMAGE_DIR);

describe('saving an imported recipe', () => {
	it('stores the recipe, photo, rating and journal together', async () => {
		const saved = await persistImportedRecipe(recipe('a', { image: JPG, rating: 4, favorite: true, journal: [{ kind: 'made', subject: '', body: 'Good', at: 'not a date' }] }), ctx);
		expect(saved).toMatchObject({ outcome: 'created', image: true });
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', saved.id)!.image).toMatch(/\.jpg$/);
		expect(get('SELECT rating, favorite FROM user_recipes WHERE recipe_id = ?', saved.id)).toEqual({ rating: 4, favorite: 1 });
		expect(all('SELECT body FROM journal WHERE recipe_id = ?', saved.id)).toEqual([{ body: 'Good' }]);
	});

	it('leaves nothing behind when part of it fails', async () => {
		const before = images();
		const bad = recipe('b', { image: PNG, journal: [{ kind: 'bogus' as never, subject: '', body: '', at: null }] });
		await expect(persistImportedRecipe(bad, ctx)).rejects.toThrow();
		expect(get("SELECT 1 FROM recipes WHERE external_id = 'b'")).toBeUndefined();
		expect(images()).toEqual(before);
	});

	it('replaces the photo on update, and skips when asked to', async () => {
		const first = get<{ id: string; image: string }>("SELECT id, image FROM recipes WHERE external_id = 'a'")!;
		const updated = await persistImportedRecipe(recipe('a', { image: PNG }), ctx);
		expect(updated).toMatchObject({ id: first.id, outcome: 'updated', image: true });
		expect(get('SELECT image FROM recipes WHERE id = ?', first.id)).not.toEqual({ image: first.image });
		// Kept while the version before the update is: undoing it brings the photo back.
		expect(existsSync(join(IMAGE_DIR, first.image))).toBe(true);
		expect(await persistImportedRecipe(recipe('a'), { ...ctx, duplicates: 'skip' })).toMatchObject({ id: first.id, outcome: 'skipped' });
	});

	it('saves a recipe once when another import saves it during the photo download', async () => {
		const other = recipe('race');
		const slow = recipe('race', { image: async () => (await persistImportedRecipe(other, { ...ctx, duplicates: 'skip' }), JPG) });
		expect(await persistImportedRecipe(slow, { ...ctx, duplicates: 'skip' })).toMatchObject({ outcome: 'skipped', image: false });
		expect(all("SELECT id FROM recipes WHERE external_id = 'race'")).toHaveLength(1);
	});

	it('keeps the recipe when its photo can’t be fetched', async () => {
		const saved = await persistImportedRecipe(recipe('c', { image: () => Promise.reject(new Error('offline')) }), ctx);
		expect(saved).toMatchObject({ outcome: 'created', image: false });
	});
});

describe('updating a recipe that’s already here', () => {
	const other = auth.createUser('other@x.test', 'Other', 'password1');
	const bodies = (id: string) => all<{ body: string }>('SELECT body FROM journal WHERE recipe_id = ? ORDER BY body', id).map((r) => r.body);
	const made = (body: string, at: string | null = '2025-03-01T10:00:00Z') => ({ kind: 'made' as const, subject: '', body, at });

	it('leaves a recipe someone else locked alone', async () => {
		const { id } = await persistImportedRecipe(recipe('locked'), ctx);
		applySwitches(id, { locked: true });
		journal.addEntry(id, user, 'made', '', 'Mine');
		const theirs = recipe('locked', { draft: { name: 'Taken over', ingredients: [], steps: [] }, journal: [made('Theirs')] });
		expect(await persistImportedRecipe(theirs, { ...ctx, userId: other })).toMatchObject({ id, outcome: 'skipped', locked: true });
		expect(get('SELECT name FROM recipes WHERE id = ?', id)).toEqual({ name: 'Recipe locked' });
		expect(bodies(id)).toEqual(['Mine']);
		// Whoever locked it can still update it.
		expect(await persistImportedRecipe(recipe('locked'), ctx)).toMatchObject({ outcome: 'updated' });
	});

	it('replaces only the journal entries it brought', async () => {
		const { id } = await persistImportedRecipe(recipe('j', { journal: [made('Old'), made('Edited here')] }), ctx);
		journal.addEntry(id, user, 'made', '', 'Written here');
		journal.addEntry(id, other, 'comment', '', 'From someone else');
		const edited = get<{ id: string }>("SELECT id FROM journal WHERE body = 'Edited here'")!.id;
		journal.updateEntry(edited, { id: user, isAdmin: false } as never, { body: 'Edited since' });
		await persistImportedRecipe(recipe('j', { journal: [made('New')] }), ctx);
		expect(bodies(id)).toEqual(['Edited since', 'From someone else', 'New', 'Written here']);
	});

	it('doesn’t repeat entries imported before they were marked', async () => {
		const { id } = await persistImportedRecipe(recipe('legacy', { journal: [made('Once')] }), ctx);
		run('UPDATE journal SET imported = 0 WHERE recipe_id = ?', id);
		await persistImportedRecipe(recipe('legacy', { journal: [made('Once')] }), ctx);
		expect(bodies(id)).toEqual(['Once']);
	});

	it('gives each person their own copy of an entry two imports share', async () => {
		const { id } = await persistImportedRecipe(recipe('shared', { journal: [made('I made this', null)] }), ctx);
		await persistImportedRecipe(recipe('shared', { journal: [made('I made this', null)] }), { ...ctx, userId: other });
		expect(all('SELECT user_id FROM journal WHERE recipe_id = ? ORDER BY user_id', id)).toEqual([user, other].sort().map((user_id) => ({ user_id })));
	});

	it('keeps a rating, favorite and temperature the import doesn’t have', async () => {
		const { id } = await persistImportedRecipe(recipe('r'), ctx);
		setUserRecipe(user, id, { rating: 5, favorite: true });
		run("UPDATE recipes SET cook_temp = '54°C' WHERE id = ?", id);
		await persistImportedRecipe(recipe('r', { favorite: true }), ctx);
		await persistImportedRecipe(recipe('r', { rating: 4 }), ctx);
		expect(get('SELECT rating, favorite FROM user_recipes WHERE recipe_id = ? AND user_id = ?', id, user)).toEqual({ rating: 4, favorite: 1 });
		expect(get('SELECT cook_temp FROM recipes WHERE id = ?', id)).toEqual({ cook_temp: '54°C' });
	});
});

describe('linking sub-recipes once an import is done', () => {
	it.each([
		['links them', () => {}, true],
		['leaves a recipe locked meanwhile', (id: string) => applySwitches(id, { locked: true }), false],
		['leaves an ingredient replaced meanwhile', (id: string) => run("UPDATE recipe_ingredients SET food = 'garlic' WHERE recipe_id = ?", id), false]
	])('%s', async (name, meanwhile, linked) => {
		const key = name.replace(/\W/g, '');
		const { id } = await persistImportedRecipe(recipe(key), { ...ctx, userId: auth.createUser(`${key}@x.test`, 'Owner', 'password1') });
		async function* items() {
			yield recipe(key, { draft: { name: `Main ${key}`, ingredients: [{ food: `Sub ${key}`, refName: `Sub ${key}` }], steps: [] } });
			meanwhile(id);
			yield recipe(`sub${key}`, { draft: { name: `Sub ${key}`, ingredients: [{ food: 'onion' }], steps: [] } });
		}
		const p = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		await applyBundle('imp', { source: 'paprika', recipes: items() }, user, { duplicates: 'update', includeMealPlan: false, includePantry: false, includeShopping: false }, p);
		expect(p).toMatchObject({ created: 1, updated: 1, failed: 0 });
		expect(get<{ r: string | null }>('SELECT ref_recipe_id AS r FROM recipe_ingredients WHERE recipe_id = ?', id)!.r !== null).toBe(linked);
	});
});

describe('running an import', () => {
	it('counts each recipe once, and unreadable items as failed', async () => {
		const items: ImportItem[] = [
			recipe('d'),
			{ failed: 'Couldn’t read e.txt' },
			recipe('f', { journal: [{ kind: 'bogus' as never, subject: '', body: '', at: null }] })
		];
		const p = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		run("INSERT INTO imports (id, source, created_by) VALUES ('imp', 'paprika', ?)", user);
		await applyBundle('imp', { source: 'paprika', recipes: items }, user, { duplicates: 'skip', includeMealPlan: false, includePantry: false, includeShopping: false }, p);
		expect(p).toMatchObject({ created: 1, failed: 2, updated: 0 });
		expect(get<{ log: string }>("SELECT log FROM imports WHERE id = 'imp'")!.log).toContain('Couldn’t read e.txt');
	});

	it('works out a recipe again once the recipe it uses has arrived', async () => {
		const items = [
			recipe('pie', { draft: { name: 'Pie', ingredients: [{ food: 'the filling', refName: 'Custard' }], steps: [] } }),
			recipe('custard', { draft: { name: 'Custard', ingredients: [{ food: 'milk' }], steps: [] } })
		];
		const p = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		await applyBundle('imp', { source: 'paprika', recipes: items }, user, { duplicates: 'skip', includeMealPlan: false, includePantry: false, includeShopping: false }, p);
		expect(get<{ allergens: string }>("SELECT allergens FROM recipes WHERE name = 'Pie'")!.allergens).toContain('milk');
	});
});

describe('a long import', () => {
	it('lets other requests in between recipes', async () => {
		run("INSERT INTO imports (id, source, created_by) VALUES ('long', 'paprika', ?)", user);
		// How many recipes were saved each time something else got a turn.
		const seen = new Set<number>();
		const p = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		let going = true;
		const other = () => { seen.add(p.created); if (going) setImmediate(other); };
		setImmediate(other);
		const items = Array.from({ length: 20 }, (_, n) => recipe(`long-${n}`));
		await applyBundle('long', { source: 'paprika', recipes: items }, user, { duplicates: 'skip', includeMealPlan: false, includePantry: false, includeShopping: false }, p);
		going = false;
		expect(p.created).toBe(20);
		expect(seen.size).toBeGreaterThanOrEqual(20);
	});

	it('never shows a link without the allergens it brings, nor links a recipe locked meanwhile', async () => {
		run("INSERT INTO imports (id, source, created_by) VALUES ('links', 'paprika', ?)", user);
		const p = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		const uses = (id: string, name: string): ImportedRecipe => ({ externalId: id, draft: { name, ingredients: [{ food: 'the sauce', refName: 'Zz sauce' }], steps: [{ text: 'Cook.' }] } });
		const items = [uses('l1', 'Zz one'), uses('l2', 'Zz two'), { externalId: 'l3', draft: { name: 'Zz sauce', ingredients: [{ food: 'peanuts' }], steps: [{ text: 'Mix.' }] } }];
		const mismatched: unknown[] = [];
		let going = true;
		const linked = () => all<{ name: string; allergens: string }>("SELECT r.name, r.allergens FROM recipes r JOIN recipe_ingredients i ON i.recipe_id = r.id WHERE i.ref_recipe_id IS NOT NULL AND r.name LIKE 'Zz%' ORDER BY r.name");
		const other = () => {
			const now = linked();
			mismatched.push(...now.filter((r) => !r.allergens.includes('peanuts')));
			// Someone else's locked recipe, from the moment the first link is in.
			if (now.length === 1) run("UPDATE recipes SET settings = '{\"locked\":true}', created_by = NULL, household_id = 'elsewhere' WHERE name = 'Zz two'");
			if (going) setImmediate(other);
		};
		run('UPDATE users SET is_admin = 0 WHERE id = ?', user);
		setImmediate(other);
		await applyBundle('links', { source: 'paprika', recipes: items }, user, { duplicates: 'skip', includeMealPlan: false, includePantry: false, includeShopping: false }, p);
		going = false;
		expect(p).toMatchObject({ created: 3, failed: 0 });
		expect(mismatched).toEqual([]);
		expect(linked().map((r) => r.name)).toEqual(['Zz one']);
	});

	it('an import cut short by a restart is failed, not running forever', async () => {
		run("INSERT INTO imports (id, source, created_by) VALUES ('cut', 'paprika', ?)", user);
		run("INSERT INTO imports (id, source, created_by, status) VALUES ('fine', 'paprika', ?, 'done')", user);
		(await import('../index')).failInterruptedImports();
		const status = (id: string) => get<{ status: string; log: string; finished_at: string | null }>('SELECT status, log, finished_at FROM imports WHERE id = ?', id)!;
		expect(status('cut')).toMatchObject({ status: 'failed', log: expect.stringContaining('restarted'), finished_at: expect.any(String) });
		expect(status('fine')).toMatchObject({ status: 'done', log: '[]' });
	});
});

describe('recipes that share a source or a name', () => {
	const run1 = async (bundle: import('../types').ImportBundle, duplicates: 'skip' | 'update' | 'copy' = 'skip') => {
		const p = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		await applyBundle('shared', bundle, user, { duplicates, includeMealPlan: false, includePantry: false, includeShopping: false }, p);
		return [p.created, p.updated, p.skipped];
	};
	const named = (like: string) => all<{ name: string }>('SELECT name FROM recipes WHERE name LIKE ? ORDER BY name', like).map((r) => r.name);
	const head = 'Title,Source,Ingredients,Directions\n';
	const cards = head + 'Gm pie,Grandma,2 apples,Bake.\nGm stew,Grandma,1 kg beef,Simmer.\nGm buns,Grandma,500 g flour,Knead.\n';

	it('come in from a CSV, once', async () => {
		expect(await run1(csv(cards))).toEqual([3, 0, 0]);
		expect(await run1(csv(cards))).toEqual([0, 0, 3]);
		expect(await run1(csv(cards), 'update')).toEqual([0, 3, 0]);
		expect(named('Gm %')).toEqual(['Gm buns', 'Gm pie', 'Gm stew']);
	});

	it('are told apart when they have the same title or page', async () => {
		const twins = 'Title,URL,Ingredients\nTwin bread,,3 bananas\nTwin bread,,500 g flour\nTwin bread,,3 bananas\nTwin a,https://x.test/twins,1 egg\nTwin b,https://x.test/twins,2 eggs\n';
		expect(await run1(csv(twins))).toEqual([4, 0, 1]);
		expect(await run1(csv(twins))).toEqual([0, 0, 5]);
	});

	it('still find the one an earlier version saved under the source', async () => {
		const [first] = [...(csv(head + 'Old pie,Aunt,2 apples,Bake.').recipes as Iterable<ImportedRecipe>)];
		const old = await persistImportedRecipe({ externalId: 'Aunt', draft: first.draft }, { ...ctx, source: 'csv' });
		const now = head + 'Old pie,Aunt,2 apples,Bake.\nOld pie,Aunt,3 pears,Bake.\nOld stew,Aunt,1 kg beef,Simmer.\n';
		expect(await run1(csv(now))).toEqual([2, 0, 1]);
		expect(await run1(csv(now), 'update')).toEqual([0, 3, 0]);
		expect(get('SELECT external_id AS e FROM recipes WHERE id = ?', old.id)).not.toEqual({ e: 'Aunt' });
		expect(named('Old %')).toEqual(['Old pie', 'Old pie', 'Old stew']);
	});

	const older = async (externalId: string, csvText: string) => {
		const [one] = [...(csv(csvText).recipes as Iterable<ImportedRecipe>)];
		return (await persistImportedRecipe({ externalId, draft: one.draft }, { ...ctx, source: 'csv' })).id;
	};
	const lines = (name: string) => all<{ t: string }>('SELECT i.original_text AS t FROM recipe_ingredients i JOIN recipes r ON r.id = i.recipe_id WHERE r.name = ? ORDER BY t', name).map((r) => r.t);

	it('find their own older copy whatever the order', async () => {
		await older('Uncle', head + 'Ord pie,Uncle,2 apples,Bake.');
		expect(await run1(csv(head + 'Ord pie,Uncle,3 pears,Bake.\nOrd pie,Uncle,2 apples,Bake.\n'))).toEqual([1, 0, 1]);
		expect(lines('Ord pie')).toEqual(['2 apples', '3 pears']);
	});

	it('take over an older copy by name alone only when no other wants it and the page is the same', async () => {
		await older('Edit pie', 'Title,Ingredients\nEdit pie,2 apples');
		expect(await run1(csv('Title,Ingredients\nEdit pie,4 apples\n'), 'update')).toEqual([0, 1, 0]);
		expect(lines('Edit pie')).toEqual(['4 apples']);
		await older('Two pie', 'Title,Ingredients\nTwo pie,2 apples');
		expect(await run1(csv('Title,Ingredients\nTwo pie,3 pears\nTwo pie,5 plums\n'), 'update')).toEqual([2, 0, 0]);
		await older('Page pie', 'Title,Ingredients\nPage pie,2 apples');
		expect(await run1(csv('Title,URL,Ingredients\nPage pie,https://x.test/page-pie,3 pears\n'), 'update')).toEqual([1, 0, 0]);
		expect(lines('Page pie')).toEqual(['2 apples', '3 pears']);
	});

	it('are matched to one older copy when the file repeats them', async () => {
		await older('Rep pie', 'Title,Ingredients\nRep pie,2 apples');
		expect(await run1(csv('Title,Ingredients\nRep pie,2 apples\nRep pie,2 apples\n'))).toEqual([0, 0, 2]);
	});

	it('keep a recipe’s page as its id, so an edited one is updated', async () => {
		const page = (what: string) => csv(`Title,URL,Ingredients\nPaged soup,https://x.test/soup,${what}\n`);
		expect(await run1(page('1 leek'))).toEqual([1, 0, 0]);
		expect(await run1(page('2 leeks'), 'update')).toEqual([0, 1, 0]);
	});

	it('come in from Tandoor and Copy Me That', async () => {
		const dal = (instruction: string) => zipSync({ 'recipe.json': strToU8(JSON.stringify({ name: 'Tw dal', steps: [{ instruction }] })) });
		const zip = () => tandoor(unzip(zipSync({ '1.zip': dal('Simmer.'), '2.zip': dal('Pressure-cook.') })));
		expect(await run1(zip())).toEqual([2, 0, 0]);
		expect(await run1(zip())).toEqual([0, 0, 2]);
		const card = (food: string) => `<div class="recipe"><div id="name">Cm cake</div><ul id="recipeIngredients"><li class="recipeIngredient">${food}</li></ul></div>`;
		const html = () => copyMeThat({ 'recipes.html': strToU8(`<html><body>${card('2 eggs')}${card('3 carrots')}</body></html>`) });
		expect(await run1(html())).toEqual([2, 0, 0]);
		expect(await run1(html())).toEqual([0, 0, 2]);
	});
});

describe('running an import again', () => {
	const someone = auth.createUser('again@x.test', 'Again', 'password1');
	const options = { duplicates: 'skip' as const, includeMealPlan: true, includeShopping: true, includePantry: true };
	const progress = () => ({ created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 });
	const item = (food: string, more = {}) => ({ quantity: 1, unit: null, food, note: null, checked: false, aisle: null, ...more });
	const stock = (food: string, quantity: number) => ({ food, quantity, unit: 'kg', minimumQuantity: null, location: null, expiresOn: null, note: null });
	const id = '0b5fca8e-6f0b-4d55-9d0c-1f2e3a4b5c6d';
	const from = async (source: string, items: ImportedRecipe[], extras?: object, how = {}) => {
		const p = progress();
		await applyBundle('none', { source, recipes: items, ...(extras ? { extras: async () => extras } : {}) } as never, someone, { ...options, ...how }, p);
		return p;
	};

	it('leaves the pantry, lists and plan as they are', async () => {
		const extras = {
			pantry: [stock('rice', 2), stock('rice', 5), stock('beans', 1)],
			shoppingLists: [{ name: 'Weekly', items: [item('milk'), item('milk', { quantity: 3 }), item('eggs')] }, { name: 'Weekly', items: [item('milk')] }],
			mealPlan: [{ date: '2026-05-01', meal: 'dinner', recipeExternalId: id.replaceAll('-', ''), title: '', note: '' }]
		};
		expect(await from('mealie-api', [recipe(id)], extras)).toMatchObject({ created: 1, pantry: 3, shoppingItems: 4, mealPlan: 1 });
		run("UPDATE pantry_items SET quantity = 0.5 WHERE food = 'beans'");
		const again = { ...extras, pantry: [...extras.pantry, stock('lentils', 1)], shoppingLists: [{ name: 'Weekly', items: [item('milk'), item('bread')] }] };
		expect(await from('mealie-backup', [recipe(id.replaceAll('-', ''))], again)).toMatchObject({ created: 0, skipped: 1, pantry: 1, shoppingItems: 1, mealPlan: 0 });
		expect(all('SELECT food, quantity FROM pantry_items ORDER BY food, quantity')).toEqual([{ food: 'beans', quantity: 0.5 }, { food: 'lentils', quantity: 1 }, { food: 'rice', quantity: 2 }, { food: 'rice', quantity: 5 }]);
		expect(all("SELECT name FROM shopping_lists WHERE name LIKE 'Weekly%'")).toEqual([{ name: 'Weekly' }]);
		expect(all('SELECT food FROM shopping_items ORDER BY position').map((r) => r.food)).toEqual(['milk', 'milk', 'eggs', 'milk', 'bread']);
	});

	it('knows a recipe that comes back in Ladlewell’s own export, and still knows it from Mealie', async () => {
		const { id: ours } = get<{ id: string }>('SELECT id FROM recipes WHERE external_id = ?', id)!;
		expect(await from('ladlewell', [recipe(ours)])).toMatchObject({ created: 0, skipped: 1 });
		expect(await from('ladlewell', [recipe(ours)], undefined, { duplicates: 'update' })).toMatchObject({ created: 0, updated: 1 });
		expect(await from('mealie-json', [recipe(id)])).toMatchObject({ created: 0, skipped: 1 });
		// From another server it's new once, and known after that.
		expect(await from('ladlewell', [recipe('elsewhere')])).toMatchObject({ created: 1 });
		expect(await from('ladlewell', [recipe('elsewhere')])).toMatchObject({ created: 0, skipped: 1 });
	});
});
