import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { db, MIGRATIONS } = await import('./db');

describe('migrations', () => {
	it('opens a fresh database at the newest version', () => {
		expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(MIGRATIONS.length);
	});

	it('moves remembered aisle renames out of the settings table', () => {
		const old = new DatabaseSync(join(dir, 'old-aisles.db'));
		for (const sql of MIGRATIONS.slice(0, 11)) old.exec(sql);
		old.exec(`INSERT INTO settings (key, value) VALUES
			('aisle-rename:Produce', 'Vegetables'), ('aisle-rename:Bakery', 'Bread'), ('site:name', '"Home"')`);
		old.exec(MIGRATIONS[11]);
		expect(old.prepare('SELECT builtin, name FROM builtin_aisles ORDER BY builtin').all()).toEqual([
			{ builtin: 'Bakery', name: 'Bread' },
			{ builtin: 'Produce', name: 'Vegetables' }
		]);
		expect(old.prepare('SELECT key FROM settings').all()).toEqual([{ key: 'site:name' }]);
	});
});
