import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all, get, IMAGE_DIR } = await import('../../db');
const auth = await import('../../auth');
const { applyBundle, persistImportedRecipe } = await import('../index');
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

	it('replaces the old photo on update, and skips when asked to', async () => {
		const first = get<{ id: string; image: string }>("SELECT id, image FROM recipes WHERE external_id = 'a'")!;
		const updated = await persistImportedRecipe(recipe('a', { image: PNG }), ctx);
		expect(updated).toMatchObject({ id: first.id, outcome: 'updated', image: true });
		expect(existsSync(join(IMAGE_DIR, first.image))).toBe(false);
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

describe('running an import', () => {
	it('counts each recipe once, and unreadable items as failed', async () => {
		const items: ImportItem[] = [
			recipe('d'),
			{ failed: 'Couldn’t read e.txt' },
			recipe('f', { journal: [{ kind: 'bogus' as never, subject: '', body: '', at: null }] })
		];
		const p = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		const { run } = await import('../../db');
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
