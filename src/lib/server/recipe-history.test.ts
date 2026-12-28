import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { IMAGE_DIR, get } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const history = await import('./recipe-history');
const { cleanOrphans } = await import('./maintenance');

const ann = auth.createUser('ann@x.test', 'Ann', 'password1');
const ben = auth.createUser('ben@x.test', 'Ben', 'password1');
const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, n]);
const read = (id: string) => recipes.getRecipe(id, null, { trashed: true })!;
const versions = (id: string) => history.recipeVersions(read(id));
const draft = (name: string, food = 'leek') => ({ name, ingredients: [{ quantity: 2, food }], steps: [{ text: 'Cook.', ingredients: [0] }], tags: ['easy'] });

describe('edit history', () => {
	it('keeps what each edit replaced and by whom, and can go back and forth', () => {
		const { id } = recipes.saveRecipe(draft('Soup'), { userId: ann });
		expect(versions(id)).toEqual([]);
		const first = read(id);
		recipes.saveRecipe({ ...draft('Stew', 'beef'), tags: ['slow'], notes: [{ title: '', text: 'Better' }] }, { id, userId: ben });
		const second = read(id);
		const [v] = versions(id);
		expect(v).toMatchObject({ editedBy: 'Ben', data: { name: 'Soup' } });
		expect(history.differences(second, v)).toEqual(['name', 'ingredients', 'notes', 'tags']);

		expect(recipes.restoreVersion(id, v.id, ann)).toMatchObject({ slug: 'soup', name: 'Soup' });
		expect({ ...read(id), updatedAt: '' }).toEqual({ ...first, updatedAt: '' });
		const [back] = versions(id); // the first version is what it is now, so it isn't listed
		expect(versions(id)).toHaveLength(1);
		expect(back).toMatchObject({ editedBy: 'Ann', data: { name: 'Stew' } });
		recipes.restoreVersion(id, back.id, ann);
		expect({ ...read(id), updatedAt: '' }).toEqual({ ...second, updatedAt: '' });
	});

	it('leaves settings and ratings alone, and only knows the recipe’s own versions', () => {
		const { id } = recipes.saveRecipe(draft('Cake'), { userId: ann });
		const other = recipes.saveRecipe(draft('Pie'), { userId: ann });
		recipes.saveRecipe(draft('Cake', 'flour'), { id, userId: ann });
		recipes.applySwitches(id, { locked: true });
		recipes.setUserRecipe(ann, id, { rating: 4 });
		const [v] = versions(id);
		expect(recipes.restoreVersion(other.id, v.id, ann)).toBeNull();
		recipes.restoreVersion(id, v.id, ann);
		expect(read(id)).toMatchObject({ settings: { locked: true }, rating: 4 });
	});

	it('keeps one version for a save that changed nothing', () => {
		const { id } = recipes.saveRecipe(draft('Rice'), { userId: ann });
		for (let i = 0; i < 3; i++) recipes.saveRecipe(draft('Rice'), { id, userId: ann });
		expect(versions(id)).toEqual([]);
		recipes.saveRecipe(draft('Rice', 'lentil'), { id, userId: ben });
		expect(versions(id).map((v) => v.editedBy)).toEqual(['Ben']);
	});

	it('follows a sub-recipe that was renamed, or is in the trash', () => {
		const stock = recipes.saveRecipe(draft('Stock'), { userId: ann });
		const { id } = recipes.saveRecipe({ name: 'Risotto', ingredients: [{ quantity: 1, food: 'stock', refSlug: 'stock' }], steps: [] }, { userId: ann });
		recipes.saveRecipe({ name: 'Risotto', ingredients: [], steps: [] }, { id, userId: ann });
		recipes.saveRecipe(draft('Broth'), { id: stock.id, userId: ann });
		recipes.trashRecipe(stock.id, ann);
		recipes.restoreVersion(id, versions(id)[0].id, ann);
		expect(get('SELECT ref_recipe_id AS ref FROM recipe_ingredients WHERE recipe_id = ?', id)).toEqual({ ref: stock.id });
	});

	it('brings the photo back, and drops photos with the last version that had them', () => {
		const { id } = recipes.saveRecipe(draft('Tart'), { userId: ann });
		const photo = recipes.attachImage(id, png(1))!;
		recipes.saveRecipe(draft('Tart'), { id, userId: ann });
		const newer = recipes.attachImage(id, png(2))!;
		cleanOrphans();
		const [v] = versions(id);
		expect(history.differences(read(id), v)).toEqual(['photo']);
		recipes.restoreVersion(id, v.id, ann);
		expect(read(id).image).toBe(photo);
		expect([photo, newer].map((f) => existsSync(join(IMAGE_DIR, f)))).toEqual([true, true]);

		for (let i = 0; i < history.KEEP_VERSIONS + 5; i++) recipes.saveRecipe(draft(`Tart ${i}`), { id, userId: ann });
		expect(versions(id)).toHaveLength(history.KEEP_VERSIONS);
		expect(history.pruneVersions()).toBeGreaterThan(0);
		expect(history.pruneVersions()).toBe(0);
		expect([photo, newer].map((f) => existsSync(join(IMAGE_DIR, f)))).toEqual([true, false]);

		const last = recipes.attachImage(id, png(3))!;
		recipes.purgeRecipe(id);
		expect([photo, last].map((f) => existsSync(join(IMAGE_DIR, f)))).toEqual([false, false]);
		expect(get('SELECT 1 FROM recipe_versions WHERE recipe_id = ?', id)).toBeUndefined();
	});
});
