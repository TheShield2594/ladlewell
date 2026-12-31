import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { ASSET_DIR } = await import('$lib/server/assets');
const { IMAGE_DIR, db, run } = await import('$lib/server/db');
const auth = await import('$lib/server/auth');
const recipes = await import('$lib/server/recipes');
const { householdPreferences, setHouseholdPreferences } = await import('$lib/server/households');
const { backupPath, createBackup, listBackups, restorePending } = await import('$lib/server/backups');
const backups = await import('./(app)/settings/backups/+page.server');
const backup = await import('./(app)/settings/backups/[name]/+server');
const restore = await import('./(app)/settings/backups/restore/+server');
const library = await import('./api/export/+server');
const oneRecipe = await import('./(app)/r/[slug]/export/+server');
const attachment = await import('./(app)/r/[slug]/assets/[id]/+server');
const photo = await import('./images/[file]/+server');
const calendar = await import('./ical/[file]/+server');
const health = await import('./healthz/+server');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

run("INSERT INTO households (id, name) VALUES ('away', 'Away')");
const person = (name: string, householdId: string, isAdmin = false) => ({ id: auth.createUser(`${name}@x.test`, name, 'password1', isAdmin, householdId), name, householdId, isAdmin, can: { manage: isAdmin } });
const boss = person('Boss', 'home', true), ana = person('Ana', 'home'), ben = person('Ben', 'away');
const pie = recipes.saveRecipe({ name: 'Pie', prepMinutes: 75, ingredients: [{ quantity: 2, unit: 'cup', food: 'flour', note: 'sifted' }], steps: [{ text: 'Mix.', section: 'Dough' }, { text: 'Rest.', section: 'Dough' }, { text: 'Bake.' }] }, { userId: ana.id });

type Handler = (e: never) => Response | Promise<Response>;
/** Call a route as someone: its response, or the status it refuses with. */
async function call(h: Handler, params: object, user: object | null = boss, { query = '', body }: { query?: string; body?: Uint8Array } = {}): Promise<Response> {
	try {
		return await h({
			params, cookies: { get: () => user && auth.startSession((user as typeof boss).id, { set: () => {} } as never, false) }, url: new URL(`http://x.test/${query}`), locals: { user, locale: 'en' },
			request: new Request('http://x.test/', { method: 'PUT', body: body as BodyInit | undefined })
		} as never);
	} catch (e) {
		const { status } = e as { status?: number };
		if (!status) throw e;
		return new Response(null, { status });
	}
}
const status = async (...a: Parameters<typeof call>) => (await call(...a)).status;
const bytes = async (r: Response) => new Uint8Array(await r.arrayBuffer());
const form = (fields: Record<string, string>) => ({ request: new Request('http://x.test/', { method: 'POST', body: new URLSearchParams(fields) }), locals: { user: boss, locale: 'en' } }) as never;

describe('backups', () => {
	it('download whole, for admins, and nothing else does', async () => {
		const { made } = (await backups.actions.now(form({}))) as { made: string };
		const r = await call(backup.GET, { name: made });
		const file = await bytes(r);
		expect(r.headers.get('content-length')).toBe(String(file.length));
		expect(Object.keys(unzipSync(file))).toContain('ladlewell.db');
		expect(await status(backup.GET, { name: made }, ana)).toBe(403);
		for (const name of ['../test.db', '../../etc/passwd', 'test.db', `../backups/${made}`, 'ladlewell-backup-2020.zip']) expect(await status(backup.GET, { name })).toBe(404);
		expect(() => backups.load({ locals: { user: ana } } as never)).toThrow();
	});

	it('are only deleted by their own names', async () => {
		const name = await createBackup();
		await backups.actions.remove(form({ name: '../test.db' }));
		expect(existsSync(join(dir, 'test.db'))).toBe(true);
		await backups.actions.remove(form({ name }));
		expect(backupPath(name)).toBeNull();
	});

	it('keep to a sensible schedule whatever is sent', async () => {
		await backups.actions.schedule(form({ every: '-5', keep: '0' }));
		expect(backups.load({ locals: { user: boss } } as never).site).toMatchObject({ backupEveryHours: 0, backupKeep: 7 });
		await backups.actions.schedule(form({ every: '1e9', keep: '1e9' }));
		expect(backups.load({ locals: { user: boss } } as never).site).toMatchObject({ backupEveryHours: 720, backupKeep: 100 });
	});

	it('are taken to restore from an admin, after a look inside and a backup of today', async () => {
		const good = await bytes(await call(backup.GET, { name: await createBackup() }));
		expect(await status(restore.PUT, {}, ana, { body: good })).toBe(403);
		expect(await status(restore.PUT, {})).toBe(400);
		for (const body of [strToU8('not a zip'), zipSync({ 'notes.txt': strToU8('x') }), zipSync({ 'ladlewell.db': strToU8('not a database') })]) {
			const r = await call(restore.PUT, {}, boss, { body });
			expect([r.status, typeof (await r.json()).error]).toEqual([400, 'string']);
		}
		expect(restorePending()).toBe(false);
		const before = listBackups().length;
		expect(await (await call(restore.PUT, {}, boss, { body: good })).json()).toEqual({ staged: true });
		expect([restorePending(), listBackups().length]).toEqual([true, before + 1]);
		expect(readdirSync(dir).filter((f) => f.endsWith('.part'))).toEqual([]);
	});
});

describe('the export', () => {
	const inside = async (user: object, query = '') => JSON.parse(Buffer.from(unzipSync(await bytes(await call(library.GET, {}, user, { query })))['ladlewell.json']).toString());

	it('holds what the person’s household may see', async () => {
		const secret = recipes.saveRecipe({ name: 'Secret', ingredients: [], steps: [] }, { userId: ben.id });
		setHouseholdPreferences('away', { ...householdPreferences('away'), separateLibrary: true } as never);
		expect((await inside(ana)).recipes.map((r: { name: string }) => r.name)).toEqual(['Pie']);
		expect((await inside(ana, `?ids=${secret.id},${pie.id}`)).recipes.map((r: { name: string }) => r.name)).toEqual(['Pie']);
		expect(await status(oneRecipe.GET, { slug: secret.slug }, ana)).toBe(404);
	});

	it('of one recipe is schema.org JSON, with its sections', async () => {
		const doc = await (await call(oneRecipe.GET, { slug: pie.slug }, ana)).json();
		expect(doc).toMatchObject({ '@type': 'Recipe', name: 'Pie', prepTime: 'PT1H15M', recipeIngredient: ['2 cup flour, sifted'] });
		expect(doc.recipeInstructions).toMatchObject([{ name: 'Dough', itemListElement: [{ text: 'Mix.' }, { text: 'Rest.' }] }, { '@type': 'HowToStep', text: 'Bake.' }]);
	});
});

describe('files', () => {
	it('attached to a recipe open in the browser only when they can’t run there', async () => {
		const add = (id: string, name: string, mime: string) => {
			writeFileSync(join(ASSET_DIR, `${id}.bin`), id);
			run('INSERT INTO recipe_assets (id, recipe_id, name, mime, size, file) VALUES (?, ?, ?, ?, 1, ?)', id, pie.id, name, mime, `${id}.bin`);
		};
		mkdirSync(ASSET_DIR, { recursive: true });
		add('scan', 'Größe "1".pdf', 'application/pdf');
		add('page', 'page.html', 'text/html');
		const view = async (id: string, query = '?view') => (await call(attachment.GET, { slug: pie.slug, id }, ana, { query })).headers;
		expect((await view('scan')).get('content-type')).toBe('application/pdf');
		expect((await view('scan', '')).get('content-disposition')).toMatch(/^attachment; filename\*=UTF-8''Gr%C3%B6%C3%9Fe%20%221%22\.pdf$/);
		expect((await view('page')).get('content-type')).toBe('application/octet-stream');
		expect((await view('page')).get('content-disposition')).toMatch(/^attachment/);
		expect((await view('page')).get('content-security-policy')).toContain('sandbox');
		expect(await status(attachment.GET, { slug: pie.slug, id: 'none' }, ana)).toBe(404);
	});

	it('are photos by their own names only', async () => {
		writeFileSync(join(IMAGE_DIR, 'a-1.png'), 'png');
		const r = await call(photo.GET, { file: 'a-1.png' }, null);
		expect([r.headers.get('content-type'), await r.text()]).toEqual(['image/png', 'png']);
		for (const file of ['../test.db', '..%2ftest.db', 'a-1.svg', 'gone.png', 'a-1.png/..']) expect(await status(photo.GET, { file }, null)).toBe(404);
	});
});

it('the calendar feed needs its token, and the health check says when the database is gone', async () => {
	expect(await status(calendar.GET, { file: 'guess.ics' }, null)).toBe(404);
	expect(await status(calendar.GET, { file: '.ics' }, null)).toBe(404);
	expect(health.GET().status).toBe(200);
	db.close();
	expect(health.GET().status).toBe(503);
});
