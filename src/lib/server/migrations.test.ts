import { describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
delete process.env.AI_API_KEY;
const { db, MIGRATIONS, applyMigration, openDatabase } = await import('./db');

describe('migrations', () => {
	it('opens a fresh database at the newest version', () => {
		expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(MIGRATIONS.length);
	});

	/** A database as version `v` left it. */
	const at = (file: string, v: number) => {
		const old = new DatabaseSync(file);
		for (const m of MIGRATIONS.slice(0, v)) applyMigration(old, m);
		old.exec(`PRAGMA user_version = ${v}`);
		return old;
	};
	const versionOf = (d: DatabaseSync) => (d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

	it('lets API tokens of single sign-on accounts work on after the upgrade', () => {
		const file = join(dir, 'sso.db');
		const old = at(file, 30);
		old.exec("INSERT INTO users (id, email, name, password_hash, household_id, auth_provider, auth_subject) VALUES ('a', 'a@x.test', 'A', '!', 'home', 'oidc', 's'), ('b', 'b@x.test', 'B', '!', 'home', NULL, NULL)");
		old.close();
		const now = openDatabase(file, join(dir, 'sso-copies'));
		const [a, b] = now.prepare('SELECT provider_seen_at AS at FROM users ORDER BY id').all() as { at: number | null }[];
		expect(Math.abs(a.at! - Date.now())).toBeLessThan(60_000);
		expect(b.at).toBeNull();
		now.close();
	});

	it('copies an older database before upgrading it, and keeps the last three copies', () => {
		const copies = join(dir, 'copies');
		const file = join(dir, 'older.db');
		const old = at(file, 22);
		old.exec("INSERT INTO settings (key, value) VALUES ('site:name', '\"Home\"')");
		old.close();
		openDatabase(file, copies).close();
		expect(readdirSync(copies)).toEqual(['ladlewell-before-upgrade-from-22.db']);
		const copy = new DatabaseSync(join(copies, 'ladlewell-before-upgrade-from-22.db'));
		expect(versionOf(copy)).toBe(22);
		expect(copy.prepare('SELECT value FROM settings').get()).toEqual({ value: '"Home"' });
		copy.close();
		// Opened again there's nothing to upgrade, so nothing to copy; nor is there with a new database.
		openDatabase(file, join(dir, 'none')).close();
		openDatabase(join(dir, 'fresh.db'), join(dir, 'none')).close();
		expect(readdirSync(dir)).not.toContain('none');
		for (const v of [19, 20, 21]) {
			at(join(dir, `v${v}.db`), v).close();
			openDatabase(join(dir, `v${v}.db`), copies).close();
		}
		expect(readdirSync(copies)).toHaveLength(3);
	});

	it('changes nothing when the copy can’t be made', () => {
		const file = join(dir, 'nocopy.db');
		at(file, 22).close();
		writeFileSync(join(dir, 'a-file'), '');
		expect(() => openDatabase(file, join(dir, 'a-file', 'copies'))).toThrow();
		const after = new DatabaseSync(file);
		expect(versionOf(after)).toBe(22);
		after.close();
	});

	it('refuses a database a newer version has used, and leaves it alone', () => {
		const file = join(dir, 'newer.db');
		const newer = new DatabaseSync(file);
		newer.exec(`CREATE TABLE future (id); PRAGMA user_version = ${MIGRATIONS.length + 3}`);
		newer.close();
		expect(() => openDatabase(file, join(dir, 'copies'))).toThrow(/newer version of Ladlewell/);
		const after = new DatabaseSync(file);
		expect([versionOf(after), after.prepare('SELECT count(*) AS n FROM sqlite_master').get()]).toEqual([MIGRATIONS.length + 3, { n: 1 }]);
		after.close();
	});

	it('keeps the recipes on a list, in order, when they get numbers', () => {
		const old = at(join(dir, 'old-refs.db'), 24);
		old.exec(`INSERT INTO households (id, name) VALUES ('h1', 'One');
			INSERT INTO shopping_lists (id, name, household_id) VALUES ('l1', 'List', 'h1');
			INSERT INTO recipes (id, slug, name) VALUES ('a', 'a', 'A'), ('b', 'b', 'B');
			INSERT INTO shopping_list_recipes (list_id, recipe_id, scale) VALUES ('l1', 'b', 3), ('l1', 'a', 1)`);
		applyMigration(old, MIGRATIONS[24]);
		expect(old.prepare('SELECT * FROM shopping_list_recipes ORDER BY id').all()).toEqual([
			{ id: 1, list_id: 'l1', recipe_id: 'b', scale: 3 }, { id: 2, list_id: 'l1', recipe_id: 'a', scale: 1 }
		]);
	});

	it('moves remembered aisle renames out of the settings table', () => {
		const old = new DatabaseSync(join(dir, 'old-aisles.db'));
		for (const m of MIGRATIONS.slice(0, 11)) applyMigration(old, m);
		old.exec(`INSERT INTO settings (key, value) VALUES
			('aisle-rename:Produce', 'Vegetables'), ('aisle-rename:Bakery', 'Bread'), ('site:name', '"Home"')`);
		applyMigration(old, MIGRATIONS[11]);
		expect(old.prepare('SELECT builtin, name FROM builtin_aisles ORDER BY builtin').all()).toEqual([
			{ builtin: 'Bakery', name: 'Bread' },
			{ builtin: 'Produce', name: 'Vegetables' }
		]);
		expect(old.prepare('SELECT key FROM settings').all()).toEqual([{ key: 'site:name' }]);
	});

	it('gives accounts without a user name one when upgrading', () => {
		const old = new DatabaseSync(join(dir, 'old-names.db'));
		for (const m of MIGRATIONS.slice(0, 12)) applyMigration(old, m);
		old.exec(`INSERT INTO users (id, email, name, password_hash, username) VALUES
			('u1', 'a@x.test', 'Ann', '!', 'jane.doe'),
			('u2', 'jane.doe@x.test', 'Jane', '!', null),
			('u3', '?!@x.test', 'Odd', '!', null),
			('u4', 'JØRn@x.test', 'Jørn', '!', null),
			('u5', '${'a'.repeat(40)}@x.test', 'Long', '!', null)`);
		applyMigration(old, MIGRATIONS[12]);
		expect(old.prepare('SELECT id, username FROM users ORDER BY id').all()).toEqual([
			{ id: 'u1', username: 'jane.doe' }, // an account with a name keeps it
			{ id: 'u2', username: 'jane.doe2' }, // a taken name gets the next number
			{ id: 'u3', username: 'cook' }, // an email with nothing usable in it
			{ id: 'u4', username: 'jørn' },
			{ id: 'u5', username: 'a'.repeat(36) } // long local parts are cut to 36 characters
		]);
	});

	it('turns the single provider of earlier versions into saved providers', () => {
		const old = new DatabaseSync(join(dir, 'old-ai.db'));
		for (const m of MIGRATIONS.slice(0, 13)) applyMigration(old, m);
		old.exec(`INSERT INTO settings (key, value) VALUES
			('site:ai.baseUrl', '"https://api.example.com/v1"'),
			('site:ai.model', '"small"'),
			('site:ai.apiKey', '"sk-1"'),
			('site:ai.visionModel', '"eyes"'),
			('site:name', '"Home"')`);
		applyMigration(old, MIGRATIONS[13]);
		expect(old.prepare('SELECT name, base_url, api_key, model, timeout_seconds, position FROM ai_providers ORDER BY position').all()).toEqual([
			{ name: 'small', base_url: 'https://api.example.com/v1', api_key: 'sk-1', model: 'small', timeout_seconds: 120, position: 0 },
			{ name: 'eyes', base_url: 'https://api.example.com/v1', api_key: 'sk-1', model: 'eyes', timeout_seconds: 120, position: 1 }
		]);
		const vision = old.prepare('SELECT id FROM ai_providers WHERE position = 1').get() as { id: string };
		expect(JSON.parse((old.prepare('SELECT value FROM settings WHERE key = ?').get('site:ai.task.image') as { value: string }).value)).toBe(vision.id);
		expect(old.prepare('SELECT key FROM settings ORDER BY key').all()).toEqual([{ key: 'site:ai.task.image' }, { key: 'site:name' }]);
	});

	it('takes a key that lived only in AI_API_KEY when upgrading', () => {
		const old = new DatabaseSync(join(dir, 'old-ai-env.db'));
		for (const m of MIGRATIONS.slice(0, 13)) applyMigration(old, m);
		old.exec(`INSERT INTO settings (key, value) VALUES
			('site:ai.baseUrl', '"https://old.example/v1"'), ('site:ai.model', '"old"')`);
		process.env.AI_API_KEY='key-from-env';
		try {
			applyMigration(old, MIGRATIONS[13]);
			expect(old.prepare('SELECT name, api_key FROM ai_providers').all()).toEqual([{ name: 'old', api_key: 'key-from-env' }]);
		} finally {
			delete process.env.AI_API_KEY;
		}
		expect(old.prepare('SELECT key FROM settings').all()).toEqual([]);
	});

	it('moves nothing on an install the lazy predecessor already moved, and drops its flag', () => {
		const old = new DatabaseSync(join(dir, 'old-ai-done.db'));
		for (const m of MIGRATIONS.slice(0, 13)) applyMigration(old, m);
		old.exec(`INSERT INTO ai_providers (id, name, base_url, api_key, model, timeout_seconds, position) VALUES ('p1', 'old', 'https://old.example/v1', null, 'old', 120, 0);
			INSERT INTO settings (key, value) VALUES ('site:ai.migrated', 'true'), ('site:name', '"Home"')`);
		applyMigration(old, MIGRATIONS[13]);
		expect(old.prepare('SELECT id, name FROM ai_providers').all()).toEqual([{ id: 'p1', name: 'old' }]);
		expect(old.prepare('SELECT key FROM settings').all()).toEqual([{ key: 'site:name' }]);
	});

	it('gives tags in other scripts their own slugs, and what refers to them follows', () => {
		const old = new DatabaseSync(join(dir, 'old-terms.db'));
		for (const m of MIGRATIONS.slice(0, 22)) applyMigration(old, m);
		old.exec(`INSERT INTO terms (id, kind, name, slug) VALUES
				('t1', 'tag', 'суп', 'recipe'), ('t2', 'tag', 'Quick', 'quick'), ('t3', 'tag', 'Łosoś', 'osos'), ('t4', 'tag', 'osos', 'x'),
				('t5', 'tool', 'Сковорода', 'recipe'), ('t6', 'category', '和食', 'recipe'), ('t7', 'tag', 'СУП', 'y');
			INSERT INTO recipes (id, slug, name) VALUES ('r1', 'r1', 'One'), ('r2', 'r2', 'Two');
			INSERT INTO recipe_terms (recipe_id, term_id) VALUES ('r1', 't1'), ('r2', 't7'), ('r1', 't3');
			INSERT INTO cookbooks (id, slug, name, filter) VALUES ('c1', 'c1', 'Soups', '{"tags":["recipe","quick"],"categories":["recipe"],"tools":["recipe"],"q":"recipe"}'), ('c2', 'c2', 'Odd', 'oops');
			INSERT INTO households (id, name, kitchen_tools) VALUES ('h1', 'One', '{"owned":["recipe"],"hideMissing":true}');
			INSERT INTO meal_rules (id, household_id, tags, categories) VALUES ('m1', 'h1', '["recipe","osos"]', '["recipe"]');`);
		applyMigration(old, MIGRATIONS[22]);
		expect(old.prepare('SELECT id, slug FROM terms ORDER BY id').all()).toEqual([
			{ id: 't1', slug: 'суп' }, { id: 't2', slug: 'quick' }, { id: 't3', slug: 'łosos' }, { id: 't4', slug: 'osos' }, // a slug another tag just left
			{ id: 't5', slug: 'сковорода' }, { id: 't6', slug: '和食' } // t7 is the same tag as t1
		]);
		expect(old.prepare('SELECT recipe_id, term_id FROM recipe_terms ORDER BY recipe_id, term_id').all()).toEqual([
			{ recipe_id: 'r1', term_id: 't1' }, { recipe_id: 'r1', term_id: 't3' }, { recipe_id: 'r2', term_id: 't1' }
		]);
		const text = (sql: string) => Object.values(old.prepare(sql).get() as Record<string, string>).map((v) => JSON.parse(v));
		expect(text("SELECT filter FROM cookbooks WHERE id = 'c1'")).toEqual([{ tags: ['суп', 'quick'], categories: ['和食'], tools: ['сковорода'], q: 'recipe' }]);
		expect(text('SELECT tags, categories FROM meal_rules')).toEqual([['суп', 'łosos'], ['和食']]);
		expect(text("SELECT kitchen_tools FROM households WHERE id = 'h1'")).toEqual([{ owned: ['сковорода'], hideMissing: true }]);
	});
});
