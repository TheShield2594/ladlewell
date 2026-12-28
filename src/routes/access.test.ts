import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { all, get, run } = await import('$lib/server/db');
const auth = await import('$lib/server/auth');
const recipes = await import('$lib/server/recipes');
const { householdPreferences, setHouseholdPreferences } = await import('$lib/server/households');
const library = await import('./(app)/+page.server');
const household = await import('./(app)/settings/household/+page.server');
const importPage = await import('./(app)/import/[id]/+page.server');
const imports = await import('./(app)/import/+page.server');
const importApi = await import('./api/imports/[id]/+server');

run("INSERT INTO households (id, name) VALUES ('away', 'Away')");
const ana = auth.createUser('ana@x.test', 'Ana', 'password1', false, 'home');
const cal = auth.createUser('cal@x.test', 'Cal', 'password1', false, 'home');
const ben = auth.createUser('ben@x.test', 'Ben', 'password1', false, 'away');
const boss = auth.createUser('boss@x.test', 'Boss', 'password1', true, 'home');
const me = (id: string) => {
	const r = get<Record<string, any>>('SELECT * FROM users WHERE id = ?', id)!;
	return { id, name: r.name, email: r.email, username: '', isAdmin: !!r.is_admin, householdId: r.household_id, locale: 'en', avatar: null, can: auth.permissionsOf(r as never) };
};
/** What a form action gets when `as` sends these fields. */
const sent = (as: string, fields: Record<string, string>) =>
	({ request: new Request('http://x.test/', { method: 'POST', body: new URLSearchParams(fields) }), locals: { user: me(as), locale: 'en' }, url: new URL('http://x.test/'), params: {} }) as never;

describe('bulk actions', () => {
	const add = (name: string, userId: string) => recipes.saveRecipe({ name, ingredients: [], steps: [], tags: ['old'] }, { userId }).id;
	const open = add('Open', ana), locked = add('Locked', ana), away = add('Away', ben);
	recipes.applySwitches(locked, { locked: true });
	setHouseholdPreferences('away', { ...householdPreferences('away'), separateLibrary: true } as never);
	const ids = [open, locked, away].join(',');
	const tags = (id: string) => recipes.getRecipe(id)!.tags;

	it('tag and untag only recipes the person may change', async () => {
		expect(recipes.recipeVisible(away, 'home')).toBe(false);
		expect(await library.actions.bulk(sent(cal, { ids, op: 'tag', name: 'new' }))).toEqual({ bulkDone: 'Changed 1 of 3 (the rest are locked).' });
		expect([open, locked, away].map(tags)).toEqual([['new', 'old'], ['old'], ['old']]);
		await library.actions.bulk(sent(cal, { ids, op: 'untag', name: 'old' }));
		expect([open, locked, away].map(tags)).toEqual([['new'], ['old'], ['old']]);
		// Whoever added it still can.
		expect(await library.actions.bulk(sent(ana, { ids: `${open},${locked}`, op: 'category', name: 'Dinner' }))).toEqual({ bulkDone: 'Updated 2 recipes.' });
	});

	it('favorite only recipes the person can see, locked or not', async () => {
		expect(await library.actions.bulk(sent(cal, { ids, op: 'favorite' }))).toEqual({ bulkDone: 'Added 2 to favorites.' });
		expect(all('SELECT recipe_id FROM user_recipes WHERE user_id = ? AND recipe_id = ?', cal, away)).toEqual([]);
	});

	it('switch settings on and delete only recipes the person may change', async () => {
		expect(await library.actions.bulk(sent(cal, { ids, op: 'settings', setting: 'public', value: 'on' }))).toMatchObject({ bulkDone: expect.stringContaining('1 of 3') });
		expect(await library.actions.bulk(sent(cal, { ids, op: 'delete' }))).toMatchObject({ trashed: [open] });
		expect([recipes.recipeVisible(locked, 'home'), recipes.recipeVisible(away, 'away')]).toEqual([true, true]);
	});
});

describe('household permissions', () => {
	const every = { invite: 'on', manage: 'on', organize: 'on', manageHousehold: 'on' };

	it('are handed out and taken away only by people who have them', async () => {
		auth.setPermissions(ana, { manageHousehold: true, organize: false, invite: false });
		auth.setPermissions(cal, { invite: true });
		await household.actions.permissions(sent(ana, { id: ana, ...every }));
		expect(me(ana).can).toEqual({ invite: false, manage: true, organize: false, manageHousehold: true });
		// The boxes for permissions Ana lacks aren't sent: Cal keeps those, and loses the one Ana unticked.
		await household.actions.permissions(sent(ana, { id: cal, manageHousehold: 'on' }));
		expect(me(cal).can).toEqual({ invite: true, manage: false, organize: true, manageHousehold: true });
	});

	it('are all the admin’s to change', async () => {
		await household.actions.permissions(sent(boss, { id: ana, ...every }));
		expect(me(ana).can).toEqual({ invite: true, manage: true, organize: true, manageHousehold: true });
	});
});

describe('import logs', () => {
	run("INSERT INTO imports (id, source, status, log, created_by) VALUES ('mine', 'csv', 'done', '[\"secret\"]', ?), ('orphan', 'csv', 'done', '[]', NULL)", ana);
	const page = (as: string, id: string) => (async () => importPage.load({ params: { id }, locals: { user: me(as), locale: 'en' } } as never))();
	const api = (as: string, id: string) => (async () => importApi.GET({ params: { id }, locals: { user: me(as), locale: 'en' } } as never))();
	const listed = (as: string) => (imports.load({ url: new URL('http://x.test/import'), locals: { user: me(as) } } as never) as { recent: { id: string }[] }).recent.map((r) => r.id).sort();

	it('are for whoever started the import, and admins', async () => {
		for (const as of [ana, boss]) {
			expect(await page(as, 'mine')).toMatchObject({ job: { log: ['secret'] } });
			expect((await api(as, 'mine')).status).toBe(200);
		}
		await expect(page(cal, 'mine')).rejects.toMatchObject({ status: 404 });
		await expect(api(cal, 'mine')).rejects.toMatchObject({ status: 404 });
		await expect(page(ana, 'orphan')).rejects.toMatchObject({ status: 404 });
		expect([listed(ana), listed(cal), listed(boss)]).toEqual([['mine'], [], ['mine', 'orphan']]);
	});
});
