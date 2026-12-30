import { describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run, MIGRATIONS, applyMigration, IMAGE_DIR } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const { recipeFor } = await import('./recipe-access');
const { publicRecipe } = await import('./explore');
const { storeImage } = await import('./images');
const { ASSET_DIR, storeAsset } = await import('./assets');
const journal = await import('./journal');
const { planEntries } = await import('./mealplan');
const shopping = await import('./shopping');

const owner = auth.createUser('owner@x.test', 'Owner', 'password1');
const other = auth.createUser('other@x.test', 'Other', 'password1');
const signedIn = (id: string): App.Locals => ({ user: auth.userFromSession(auth.startSession(id, { set() {} } as never, false))!, locale: 'en' });
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);
const status = (fn: () => unknown) => {
	try {
		fn();
		return 200;
	} catch (e) {
		return (e as { status: number }).status;
	}
};

describe('share links', () => {
	it('moves links kept in settings onto their recipe when upgrading', () => {
		const old = new DatabaseSync(join(dir, 'old.db'));
		for (const m of MIGRATIONS.slice(0, 9)) applyMigration(old, m);
		old.exec(`INSERT INTO recipes (id, slug, name) VALUES ('r1', 'soup', 'Soup'), ('r2', 'stew', 'Stew');
			INSERT INTO settings (key, value) VALUES ('share:r1', 'tok1'), ('sharetoken:tok1', 'r1'), ('site:name', '"Home"')`);
		applyMigration(old, MIGRATIONS[9]);
		expect(old.prepare('SELECT id, share_token FROM recipes ORDER BY id').all()).toEqual([{ id: 'r1', share_token: 'tok1' }, { id: 'r2', share_token: null }]);
		expect(old.prepare('SELECT key FROM settings').all()).toEqual([{ key: 'site:name' }]);
		old.close();
	});

	it('turns on, keeps its token, and turns off', () => {
		const { id, slug } = recipes.saveRecipe({ name: 'Bread', ingredients: [], steps: [] }, { userId: owner });
		expect(recipes.isPublic(slug)).toBe(false);
		recipes.setShared(id, true);
		const token = recipes.shareToken(id)!;
		recipes.setShared(id, true);
		expect(recipes.shareToken(id)).toBe(token);
		expect(recipes.recipeByShareToken(token)?.id).toBe(id);
		expect(recipes.listRecipes(null, { publicOnly: true }).items.map((r) => r.id)).toContain(id);
		recipes.setShared(id, false);
		expect(recipes.recipeByShareToken(token)).toBeNull();
		expect(recipes.isPublic(id)).toBe(false);
	});
});

describe('purgeRecipe', () => {
	it('takes the photo, attachments and share link with it', () => {
		const { id } = recipes.saveRecipe({ name: 'Cake', ingredients: [], steps: [] }, { userId: owner });
		const image = storeImage(id, PNG)!;
		recipes.setRecipeImage(id, image);
		const file = storeAsset(new Uint8Array([1, 2, 3]))!;
		run('INSERT INTO recipe_assets (id, recipe_id, name, file) VALUES (?, ?, ?, ?)', 'a1', id, 'Scan', file);
		recipes.setShared(id, true);
		const token = recipes.shareToken(id)!;

		expect(recipes.purgeRecipe(id)).toBe(true);
		expect(recipes.getRecipe(id)).toBeNull();
		expect(existsSync(join(IMAGE_DIR, image))).toBe(false);
		expect(existsSync(join(ASSET_DIR, file))).toBe(false);
		expect(recipes.recipeByShareToken(token)).toBeNull();
		expect(recipes.purgeRecipe(id)).toBe(false);
	});

	it('still finishes when a file can’t be deleted', () => {
		const { id } = recipes.saveRecipe({ name: 'Stuck', ingredients: [], steps: [] }, { userId: owner });
		// A directory where the attachment file should be: unlinking it fails, even for root.
		const file = '00000000-0000-4000-8000-000000000000';
		mkdirSync(join(ASSET_DIR, file), { recursive: true });
		run('INSERT INTO recipe_assets (id, recipe_id, name, file) VALUES (?, ?, ?, ?)', 'a2', id, 'Scan', file);
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(recipes.purgeRecipe(id)).toBe(true);
		expect(recipes.getRecipe(id)).toBeNull();
		expect(warn).toHaveBeenCalledOnce();
		warn.mockRestore();
	});

	it('keeps a photo another recipe still uses', () => {
		const { id } = recipes.saveRecipe({ name: 'Pie', ingredients: [], steps: [] }, { userId: owner });
		const image = storeImage(id, PNG)!;
		recipes.setRecipeImage(id, image);
		const copy = recipes.duplicateRecipe(id, owner)!;
		recipes.purgeRecipe(id);
		expect(existsSync(join(IMAGE_DIR, image))).toBe(true);
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', copy.id)?.image).toBe(image);
	});
});

describe('the trash', () => {
	const hid = signedIn(owner).user!.householdId;

	it('hides a trashed recipe everywhere and brings it back as it was', () => {
		const { id, slug } = recipes.saveRecipe({ name: 'Trifle', ingredients: [{ originalText: '2 eggs', quantity: 2, food: 'eggs' }], steps: [] }, { userId: owner });
		const image = storeImage(id, PNG)!;
		recipes.setRecipeImage(id, image);
		recipes.setUserRecipe(owner, id, { rating: 4, favorite: true });
		recipes.setShared(id, true);
		const token = recipes.shareToken(id)!;
		run("INSERT INTO meal_plan (id, date, meal, recipe_id, household_id) VALUES ('m-trifle', '2031-01-01', 'dinner', ?, ?)", id, hid);
		const list = shopping.ensureList(hid);
		shopping.addRecipeToList(list, id, 1);

		expect(recipes.trashRecipe(id, owner)).toBe(true);
		expect(recipes.trashRecipe(id, owner)).toBe(false);
		expect(recipes.getRecipe(id)).toBeNull();
		expect(status(() => recipeFor(signedIn(owner), slug))).toBe(404);
		expect(recipes.listRecipes(owner, { limit: 500 }).items.map((r) => r.id)).not.toContain(id);
		expect(recipes.listRecipes(owner, { q: 'Trifle' }).total).toBe(0);
		expect(recipes.recipeByShareToken(token)).toBeNull();
		expect(recipes.isPublic(slug)).toBe(false);
		expect(planEntries(hid, '2031-01-01', '2031-01-01')).toEqual([]);
		expect(shopping.listRecipeRefs(list).map((r) => r.id)).not.toContain(id);
		expect(existsSync(join(IMAGE_DIR, image))).toBe(true);

		const trash = recipes.listTrash(hid);
		expect(trash.map((r) => r.id)).toContain(id);
		expect(trash.find((r) => r.id === id)).toMatchObject({ name: 'Trifle', deletedBy: 'Owner', daysLeft: recipes.TRASH_DAYS });
		expect(recipes.trashCount(hid)).toBeGreaterThan(0);

		expect(recipes.restoreRecipe(id)).toBe(true);
		expect(recipes.restoreRecipe(id)).toBe(false);
		const back = recipes.getRecipe(id, owner)!;
		expect(back).toMatchObject({ slug, image, rating: 4, favorite: true });
		expect(recipes.recipeByShareToken(token)?.id).toBe(id);
		expect(planEntries(hid, '2031-01-01', '2031-01-01').map((m) => m.recipe_id)).toEqual([id]);
		expect(shopping.listRecipeRefs(list).map((r) => r.id)).toContain(id);
		expect(recipes.listTrash(hid).map((r) => r.id)).not.toContain(id);
	});

	it('keeps a link to a sub-recipe in the trash when the recipe using it, or a copy of it, is saved', () => {
		const pesto = recipes.saveRecipe({ name: 'Pesto', ingredients: [], steps: [] }, { userId: owner });
		const lines = [{ quantity: 1, unit: 'cup', food: 'pesto', refName: 'Pesto' }];
		const pasta = recipes.saveRecipe({ name: 'Pesto pasta', ingredients: lines, steps: [] }, { userId: owner });
		recipes.trashRecipe(pesto.id, owner);
		// The editor sends the name, the API and the ingredients page the slug.
		recipes.saveRecipe({ name: 'Pesto pasta', ingredients: lines, steps: [] }, { id: pasta.id });
		recipes.saveRecipe(recipes.getRecipe(pasta.id)!, { id: pasta.id });
		const copy = recipes.duplicateRecipe(pasta.id, owner)!;
		// One that never used it doesn't get a link to something nobody can see.
		const other = recipes.saveRecipe({ name: 'Pesto toast', ingredients: lines, steps: [] }, { userId: owner });
		recipes.restoreRecipe(pesto.id);
		const refs = [pasta, copy, other].map((r) => recipes.getRecipe(r.id)!.ingredients[0].refSlug);
		expect(refs).toEqual([pesto.slug, pesto.slug, undefined]);
	});

	it('keeps a trashed recipe’s slug, so restoring it never clashes', () => {
		const first = recipes.saveRecipe({ name: 'Flan', ingredients: [], steps: [] }, { userId: owner });
		recipes.trashRecipe(first.id, owner);
		const second = recipes.saveRecipe({ name: 'Flan', ingredients: [], steps: [] }, { userId: owner });
		expect(second.slug).not.toBe(first.slug);
		recipes.restoreRecipe(first.id);
		expect(recipes.getRecipe(first.slug)?.id).toBe(first.id);
	});

	it('purges what has been there longer than the trash keeps it', () => {
		const old = recipes.saveRecipe({ name: 'Aspic', ingredients: [], steps: [] }, { userId: owner });
		const recent = recipes.saveRecipe({ name: 'Jelly', ingredients: [], steps: [] }, { userId: owner });
		const image = storeImage(old.id, PNG)!;
		recipes.setRecipeImage(old.id, image);
		recipes.trashRecipe(old.id, owner);
		recipes.trashRecipe(recent.id, owner);
		run("UPDATE recipes SET deleted_at = datetime('now', '-31 days') WHERE id = ?", old.id);
		expect(recipes.listTrash(hid).find((r) => r.id === old.id)?.daysLeft).toBe(0);

		expect(recipes.purgeExpiredTrash()).toBe(1);
		expect(get('SELECT 1 FROM recipes WHERE id = ?', old.id)).toBeUndefined();
		expect(existsSync(join(IMAGE_DIR, image))).toBe(false);
		expect(recipes.getRecipe(recent.id, null, { trashed: true })?.id).toBe(recent.id);
	});
});

describe('attachImage', () => {
	it('replaces the photo and takes the old file with it', () => {
		const { id } = recipes.saveRecipe({ name: 'Muffins', ingredients: [], steps: [] }, { userId: owner });
		const first = recipes.attachImage(id, PNG)!;
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', id)?.image).toBe(first);
		expect(existsSync(join(IMAGE_DIR, first))).toBe(true);
		const second = recipes.attachImage(id, new Uint8Array([...PNG, 9]))!;
		expect(second).not.toBe(first);
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', id)?.image).toBe(second);
		expect(existsSync(join(IMAGE_DIR, first))).toBe(false);
	});

	it('leaves the recipe alone when the bytes aren’t an image', () => {
		const { id } = recipes.saveRecipe({ name: 'Waffles', ingredients: [], steps: [] }, { userId: owner });
		const image = recipes.attachImage(id, PNG)!;
		expect(recipes.attachImage(id, new Uint8Array([1, 2, 3, 4]))).toBeNull();
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', id)?.image).toBe(image);
		expect(existsSync(join(IMAGE_DIR, image))).toBe(true);
	});

	it('returns null for oversize bytes without touching the recipe', () => {
		const { id } = recipes.saveRecipe({ name: 'Feast', ingredients: [], steps: [] }, { userId: owner });
		const image = recipes.attachImage(id, PNG)!;
		expect(recipes.attachImage(id, new Uint8Array(15 * 1024 * 1024 + 1))).toBeNull();
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', id)?.image).toBe(image);
	});

	it('keeps the old file when a duplicate still uses it', () => {
		const { id } = recipes.saveRecipe({ name: 'Tart', ingredients: [], steps: [] }, { userId: owner });
		const first = recipes.attachImage(id, PNG)!;
		const copy = recipes.duplicateRecipe(id, owner)!;
		const second = recipes.attachImage(id, new Uint8Array([...PNG, 7]))!;
		expect(second).not.toBe(first);
		expect(existsSync(join(IMAGE_DIR, first))).toBe(true);
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', copy.id)?.image).toBe(first);
	});

	it('keeps the old file when a journal entry still uses it', () => {
		const { id } = recipes.saveRecipe({ name: 'Pancakes', ingredients: [], steps: [] }, { userId: owner });
		const first = recipes.attachImage(id, PNG)!;
		journal.addEntry(id, owner, 'made', 'Owner', 'Same shot', { image: first });
		const second = recipes.attachImage(id, new Uint8Array([...PNG, 8]))!;
		expect(second).not.toBe(first);
		expect(get<{ image: string }>('SELECT image FROM recipes WHERE id = ?', id)?.image).toBe(second);
		expect(existsSync(join(IMAGE_DIR, first))).toBe(true);
	});
});

describe('recipeFor', () => {
	it('is 404 for a missing recipe and 403 for editing someone else’s locked one', () => {
		const { id, slug } = recipes.saveRecipe({ name: 'Locked soup', ingredients: [], steps: [], settings: { locked: true } }, { userId: owner });
		expect(status(() => recipeFor(signedIn(other), 'no-such-recipe'))).toBe(404);
		expect(recipeFor(signedIn(other), slug).id).toBe(id);
		expect(status(() => recipeFor(signedIn(other), slug, { edit: true }))).toBe(403);
		expect(recipeFor(signedIn(owner), id, { edit: true }).id).toBe(id);
	});
});

describe('publicRecipe', () => {
	it('hides nutrition when asked and links only to public sub-recipes', () => {
		const sauce = recipes.saveRecipe({ name: 'Secret sauce', ingredients: [], steps: [] }, { userId: owner });
		const { id } = recipes.saveRecipe(
			{ name: 'Pasta', nutrition: { calories: '500' }, settings: { hideNutrition: true }, ingredients: [{ food: null, note: 'a spoonful', refSlug: sauce.slug }], steps: [{ text: 'Cook.' }] },
			{ userId: owner }
		);
		const p = publicRecipe(recipes.getRecipe(id, owner)!);
		expect(p.nutrition).toBeNull();
		expect(p.ingredients[0]).toMatchObject({ food: null, note: 'a spoonful' });
		expect(JSON.stringify(p)).not.toContain('Secret');
		expect(p.ingredients[0].refSlug).toBeUndefined();
		expect(p).not.toHaveProperty('createdBy');
		expect(p).not.toHaveProperty('settings');
		recipes.setShared(sauce.id, true);
		expect(publicRecipe(recipes.getRecipe(id)!).ingredients[0]).toMatchObject({ refSlug: sauce.slug });
	});
});

describe('markMade', () => {
	it('logs the entry for the person', () => {
		const { id, slug } = recipes.saveRecipe({ name: 'Toast', ingredients: [], steps: [] }, { userId: owner });
		const entry = journal.markMade({ id, slug }, { id: other, name: 'Other' }, { body: 'Crisp' });
		expect(get('SELECT kind, user_id, body FROM journal WHERE id = ?', entry)).toEqual({ kind: 'made', user_id: other, body: 'Crisp' });
	});
});

describe('attachments', () => {
	it('are added, found by the recipe’s id, and removed with their file', async () => {
		const { addRecipeAsset, recipeAssets, recipeAssetFile, removeRecipeAsset } = await import('./assets');
		const { id } = recipes.saveRecipe({ name: 'Scanned card', ingredients: [], steps: [] }, { userId: owner });
		const a = addRecipeAsset(id, new Uint8Array([1, 2, 3]), 'Card.pdf', 'application/pdf')!;
		expect(recipeAssets(id)).toEqual([{ id: a, name: 'Card.pdf', mime: 'application/pdf', size: 3 }]);
		const file = recipeAssetFile(id, a)!;
		expect(file).toMatchObject({ name: 'Card.pdf', mime: 'application/pdf' });
		expect(recipeAssetFile('another-recipe', a)).toBeNull();
		expect(removeRecipeAsset('another-id', a)).toBe(false);
		expect(removeRecipeAsset(id, a)).toBe(true);
		expect(existsSync(file.path)).toBe(false);
		expect(recipeAssets(id)).toEqual([]);
	});
});

describe('a recipe’s journal', () => {
	it('shows who can change each entry, and only “made” entries when comments are off', () => {
		const { id, slug } = recipes.saveRecipe({ name: 'Porridge', ingredients: [], steps: [] }, { userId: owner });
		journal.markMade({ id, slug }, { id: owner, name: 'Owner' });
		journal.addEntry(id, other, 'comment', 'Other', 'Needs salt');
		const asOwner = { id: owner, isAdmin: false };
		expect(journal.recipeJournal(id, asOwner).map((e) => [e.kind, e.canChange])).toEqual(
			expect.arrayContaining([['made', true], ['comment', false]])
		);
		expect(journal.recipeJournal(id, asOwner, { madeOnly: true }).map((e) => e.kind)).toEqual(['made']);
		expect(recipes.recipesUsing(id)).toEqual([]);
	});
});

describe('names in other scripts', () => {
	it('keeps tags apart, and doesn’t take one sub-recipe for another', () => {
		const soup = recipes.saveRecipe({ name: 'Борщ', ingredients: [], steps: [], tags: ['суп'] });
		const miso = recipes.saveRecipe({ name: '味噌汁', ingredients: [{ food: 'x', refName: '出汁' }], steps: [], tags: ['和食'] });
		expect(recipes.getRecipe(soup.id)!.tags).toEqual(['суп']);
		expect(recipes.getRecipe(miso.id)!.tags).toEqual(['和食']);
		expect(recipes.getRecipe(miso.id)!.ingredients[0].refSlug).toBeUndefined();
	});
});
