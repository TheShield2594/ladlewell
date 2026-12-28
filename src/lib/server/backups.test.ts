import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { strToU8, unzipSync, zipSync } from 'fflate';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'ladlewell.db');
const { IMAGE_DIR, db, run } = await import('./db');
const { BACKUP_DIR, backupRunning, createBackup, lastBackupAt, listBackups, restorePending, stageRestore } = await import('./backups');
const { applyPendingRestore, RESTORE_FILE } = await import('./restore');
const { exportAll } = await import('./export');
const { saveRecipe } = await import('./recipes');
const { openFile } = await import('./importers');
const { openZip, writeZip } = await import('./zip-stream');

const photo = (n: number) => new Uint8Array(3000).map((_, i) => (i * n) % 251);
const stream = (b: Uint8Array) => new Blob([b as BlobPart]).stream();
const collect = async (s: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(s as unknown as BodyInit).arrayBuffer());

beforeAll(() => {
	run("INSERT INTO settings (key, value) VALUES ('site:marker', '\"kept\"')");
	for (let i = 1; i <= 30; i++) writeFileSync(join(IMAGE_DIR, `photo-${i}.jpg`), photo(i));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('zip files written a piece at a time', () => {
	it('read back in this reader and in others, skipping files that have gone', async () => {
		const path = join(dir, 'a.zip');
		const long = Buffer.alloc(3 * 1024 * 1024, 'ladle');
		writeFileSync(join(dir, 'long.bin'), long);
		await writeZip(path, [
			{ name: 'käse/long.bin', path: join(dir, 'long.bin') }, { name: 'gone', path: join(dir, 'nope') },
			{ name: 'made.txt', data: (async function* () { yield strToU8('one '); yield strToU8('two'); })() }, { name: 'empty', data: (async function* () {})() }
		]);
		const files = unzipSync(readFileSync(path));
		expect(Object.keys(files)).toEqual(['käse/long.bin', 'made.txt', 'empty']);
		expect(Buffer.compare(files['käse/long.bin'], long)).toBe(0);
		expect(Buffer.from(files['made.txt']).toString()).toBe('one two');
		const zip = openZip(path);
		zip.extract(zip.entries[0], join(dir, 'copy.bin'));
		zip.close();
		expect(Buffer.compare(readFileSync(join(dir, 'copy.bin')), long)).toBe(0);
	});

	it('holds more entries than the original format counts', async () => {
		const path = join(dir, 'many.zip');
		await writeZip(path, (function* () { for (let i = 0; i < 66_000; i++) yield { name: `f${i}`, data: (async function* () {})() }; })());
		const zip = openZip(path);
		zip.close();
		expect(zip.entries).toHaveLength(66_000);
		expect(zip.entries.at(-1)!.name).toBe('f65999');
	}, 30_000);

	it('are refused when they were cut off', async () => {
		const path = join(dir, 'cut.zip');
		await writeZip(path, [{ name: 'a', path: join(IMAGE_DIR, 'photo-1.jpg') }]);
		truncateSync(path, statSync(path).size - 30);
		expect(() => openZip(path)).toThrow('Not a zip file');
	});
});

describe('backups', () => {
	it('hold the database and every photo, one at a time, with nothing left over', async () => {
		const [a, b] = [createBackup(), createBackup()];
		expect(backupRunning()).toBe(true);
		const names = [await a, await b];
		expect(new Set(names).size).toBe(2);
		expect(backupRunning()).toBe(false);
		expect(readdirSync(BACKUP_DIR).sort()).toEqual([...names].sort());
		const files = unzipSync(readFileSync(join(BACKUP_DIR, names[1])));
		expect(Object.keys(files)).toHaveLength(31);
		expect([...files['images/photo-7.jpg']]).toEqual([...photo(7)]);
	});

	it('that were cut off don’t count as recent, and go with the next one', async () => {
		for (const b of listBackups()) rmSync(join(BACKUP_DIR, b.name));
		const [empty, cut] = ['ladlewell-backup-2026-01-01T00-00-00-000Z.zip', 'ladlewell-backup-2026-01-02T00-00-00-000Z.zip'];
		writeFileSync(join(BACKUP_DIR, empty), '');
		writeFileSync(join(BACKUP_DIR, cut), 'PK\x03\x04 half of it');
		expect(listBackups()).toEqual([]);
		expect(lastBackupAt()).toBe(0);
		const made = await createBackup();
		expect(readdirSync(BACKUP_DIR)).toEqual([made]);
	});

	it('leave nothing behind when they fail', async () => {
		const before = readdirSync(BACKUP_DIR);
		const exec = vi.spyOn(db, 'exec').mockImplementationOnce((sql) => {
			// The disk fills up halfway through the copy of the database.
			writeFileSync(/'(.+)'/.exec(sql)![1], 'half');
			throw new Error('database or disk is full');
		});
		await expect(createBackup()).rejects.toThrow('disk is full');
		exec.mockRestore();
		expect(readdirSync(BACKUP_DIR)).toEqual(before);
		expect(backupRunning()).toBe(false);
		// And the next one still runs.
		await expect(createBackup()).resolves.toMatch(/^ladlewell-backup-/);
	});

	it('restore the database and photos, compressed again or not', async () => {
		const name = listBackups()[0].name;
		const original = readFileSync(join(BACKUP_DIR, name));
		for (const upload of [new Uint8Array(original), zipSync(unzipSync(original), { level: 6 })]) {
			expect(await stageRestore(stream(upload))).toBeNull();
			expect(restorePending()).toBe(true);
			const target = mkdtempSync(join(tmpdir(), 'ladlewell-restore-'));
			writeFileSync(join(target, RESTORE_FILE), readFileSync(join(dir, RESTORE_FILE)));
			mkdirSync(join(target, 'images'));
			writeFileSync(join(target, 'images', 'old.jpg'), 'old');
			applyPendingRestore(target, join(target, 'ladlewell.db'));
			expect(readdirSync(join(target, 'images'))).toHaveLength(30);
			expect([...readFileSync(join(target, 'images', 'photo-9.jpg'))]).toEqual([...photo(9)]);
			expect(existsSync(join(target, RESTORE_FILE))).toBe(false);
			const db = new DatabaseSync(join(target, 'ladlewell.db'));
			expect(db.prepare("SELECT value FROM settings WHERE key = 'site:marker'").get()).toEqual({ value: '"kept"' });
			db.close();
			rmSync(target, { recursive: true });
			rmSync(join(dir, RESTORE_FILE));
		}
	});

	it('are checked before they’re staged', async () => {
		expect(await stageRestore(stream(strToU8('hello')))).toBe('That isn’t a zip file.');
		expect(await stageRestore(stream(readFileSync(join(BACKUP_DIR, listBackups()[0].name)).subarray(0, 50_000)))).toBe('That isn’t a zip file.');
		expect(await stageRestore(stream(zipSync({ 'ladlewell.json': strToU8('{}') })))).toMatch(/no ladlewell\.db/);
		expect(restorePending()).toBe(false);
		expect(readdirSync(dir).filter((f) => f.startsWith('.restore-'))).toEqual([]);
	});
});

describe('the export', () => {
	it('can be imported again, and its temporary file goes', async () => {
		const { id } = saveRecipe({ name: 'Rice “pudding”', ingredients: [{ quantity: 1, unit: 'l', food: 'milk' }], steps: [{ text: 'Simmer.' }] }, {});
		saveRecipe({ name: 'Toast', ingredients: [], steps: [] }, {});
		run("UPDATE recipes SET image = 'photo-3.jpg' WHERE id = ?", id);
		const { stream: s, size } = await exportAll(null);
		const bytes = await collect(s);
		expect(bytes.length).toBe(size);
		const bundle = openFile(bytes, 'export.zip');
		expect(bundle.source).toBe('ladlewell');
		const items = [...(bundle.recipes as Iterable<{ draft: { name: string }; image: Uint8Array | null }>)];
		expect(items.map((i) => i.draft.name).sort()).toEqual(['Rice “pudding”', 'Toast']);
		expect([...items.find((i) => i.image)!.image!]).toEqual([...photo(3)]);
		expect(Object.keys(JSON.parse(Buffer.from(unzipSync(bytes)['ladlewell.json']).toString()))).toEqual(['app', 'version', 'exportedAt', 'recipes', 'mealPlan', 'pantry', 'shoppingLists', 'cookbooks']);
		await expect.poll(() => readdirSync(dir).filter((f) => f.startsWith('.export-'))).toEqual([]);
	});
});
