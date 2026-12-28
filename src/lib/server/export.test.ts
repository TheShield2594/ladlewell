import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all, get, run, IMAGE_DIR } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const journal = await import('./journal');
const assets = await import('./assets');
const plan = await import('./mealplan');
const shopping = await import('./shopping');
const pantry = await import('./pantry');
const cookbooks = await import('./cookbooks');
const { storeImage } = await import('./images');
const { exportAll } = await import('./export');
const { getImport, openFile, startImport } = await import('./importers');

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const jpg = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, n]);
const cook = auth.createUser('cook@x.test', 'Cook', 'password1');
const guest = auth.createUser('guest@x.test', 'Guest', 'password1');
const zip = async (ids?: string[]) => new Uint8Array(await new Response((await exportAll(cook, ids, 'home')).stream as unknown as BodyInit).arrayBuffer());
const load = async (bytes: Uint8Array, duplicates: 'skip' | 'update' | 'copy' = 'skip') => {
	const id = startImport(() => openFile(bytes, 'export.zip'), 'ladlewell', cook, { duplicates, includeMealPlan: true, includePantry: true, includeShopping: true });
	await expect.poll(() => getImport(id, { id: cook, isAdmin: true })!.status).toBe('done');
	return getImport(id, { id: cook, isAdmin: true })!;
};
/** Everything the export promises to bring, without the ids another server gives. */
const kitchen = () => ({
	journal: all('SELECT r.name, j.user_id AS author, j.kind, j.body, j.at, j.image IS NOT NULL AS photo FROM journal j JOIN recipes r ON r.id = j.recipe_id ORDER BY j.at'),
	attachments: all('SELECT r.name AS recipe, a.name, a.mime, a.size FROM recipe_assets a JOIN recipes r ON r.id = a.recipe_id'),
	plan: all('SELECT m.date, m.meal, r.name, m.title, m.scale, m.series_id IS NOT NULL AS repeats FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id ORDER BY m.date'),
	lists: all('SELECT l.name, l.label_order, i.food, i.quantity, i.unit, i.checked, i.aisle FROM shopping_lists l JOIN shopping_items i ON i.list_id = l.id ORDER BY l.name, i.position'),
	pantry: all('SELECT food, quantity, unit, minimum_quantity, location, expires_on, note FROM pantry_items'),
	cookbooks: all('SELECT name, description, filter, household_id FROM cookbooks ORDER BY position')
});

describe('moving to another server with the export', () => {
	const soup = recipes.saveRecipe({ name: 'Soup', ingredients: [{ quantity: 1, food: 'leek' }], steps: [], tags: ['Quick'] }, { userId: cook }).id;
	const gone = recipes.saveRecipe({ name: 'Gone', ingredients: [], steps: [] }, { userId: cook }).id;
	recipes.attachImage(soup, jpg(1));
	journal.addEntry(soup, cook, 'made', 'Made this', 'Lovely', { day: '2025-03-01', image: storeImage(soup, jpg(2)) });
	assets.addRecipeAsset(soup, new Uint8Array([1, 2, 3]), 'Scan.pdf', 'application/pdf');
	plan.addRepeatingMeal('home', cook, { date: '2030-01-04', meal: 'dinner', recipeId: soup, scale: 2 }, 'weekly', '2030-01-11');
	plan.addMeal('home', cook, { date: '2030-01-05', meal: 'lunch', title: 'Leftovers' });
	plan.addMeal('home', cook, { date: '2030-01-06', meal: 'dinner', recipeId: gone, note: 'not this one' });
	recipes.trashRecipe(gone, cook);
	const list = shopping.createList('home', 'Market');
	shopping.setLabelOrder(list, ['Dairy & eggs', 'Produce']);
	shopping.applyListOps(list, [{ op: 'add', id: 'i1', text: '2 l milk' }, { op: 'add', id: 'i2', text: 'bread' }, { op: 'check', id: 'i2', checked: true }]);
	pantry.addPantryItem('home', { food: 'rice', quantity: 1, unit: 'kg', minimum_quantity: 2, location: 'Shelf', expires_on: '2031-02-03', note: 'brown' });
	cookbooks.saveCookbook({ name: 'Weeknights', description: 'Fast', filter: { tags: ['quick'], maxMinutes: 30 }, householdId: null });
	cookbooks.saveCookbook({ name: 'Ours', description: '', filter: {}, householdId: 'home', public: true });

	it('brings the journal, attachments, plan, lists, pantry and cookbooks', async () => {
		run('DELETE FROM meal_plan WHERE recipe_id = ?', gone);
		const before = kitchen();
		journal.addEntry(soup, guest, 'comment', 'Guest', 'More salt', { day: '2025-04-01' });
		plan.addMeal('home', cook, { date: '2030-01-06', meal: 'dinner', recipeId: gone, note: 'not this one' });
		const bytes = await zip();

		// Another server: nothing of this is there yet.
		for (const t of ['recipes', 'meal_plan', 'shopping_lists', 'pantry_items', 'cookbooks', 'terms']) run(`DELETE FROM ${t}`);
		for (const d of [IMAGE_DIR, assets.ASSET_DIR]) for (const f of readdirSync(d)) rmSync(join(d, f), { recursive: true });
		await load(bytes);
		const { journal: [mine, other], ...rest } = kitchen();
		const { journal: [was], ...same } = before;
		expect(rest).toEqual(same);
		expect(mine).toEqual(was);
		// Someone else's words aren't put in the importer's mouth.
		expect(other).toMatchObject({ author: null, body: 'More salt' });
		expect(get('SELECT subject FROM journal WHERE user_id IS NULL')).toEqual({ subject: 'Guest' });
		expect([...readFileSync(join(IMAGE_DIR, get<{ image: string }>('SELECT image FROM journal WHERE image IS NOT NULL')!.image))]).toEqual([...jpg(2)]);
		expect([...readFileSync(join(assets.ASSET_DIR, get<{ file: string }>('SELECT file FROM recipe_assets')!.file))]).toEqual([1, 2, 3]);
	});

	it('changes nothing when run again, even after an entry was edited', async () => {
		const bytes = await zip();
		run("UPDATE journal SET body = 'Lovely, really' WHERE body = 'Lovely'");
		const before = kitchen();
		await load(bytes);
		await load(bytes, 'update');
		expect(kitchen()).toEqual(before);
		await load(bytes, 'copy');
		expect(get<{ n: number }>("SELECT count(*) AS n FROM journal")!.n).toBe(4);
	});

	it('leaves the journal and the household out of some recipes sent on', async () => {
		const id = get<{ id: string }>("SELECT id FROM recipes WHERE name = 'Soup'")!.id;
		const bundle = openFile(await zip([id]), 'export.zip');
		const [item] = [...(bundle.recipes as Iterable<{ journal: unknown[]; attachments: unknown[] }>)];
		expect([item.journal.length, item.attachments.length]).toEqual([0, 1]);
		expect(await bundle.extras!()).toEqual({ mealPlan: [], pantry: [], shoppingLists: [], cookbooks: [] });
	});
});
