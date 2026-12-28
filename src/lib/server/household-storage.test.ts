import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run, MIGRATIONS, applyMigration } = await import('./db');
const auth = await import('./auth');
const households = await import('./households');
const ical = await import('./ical');
const pantry = await import('./pantry');

describe('upgrading to per-user and per-household columns', () => {
	it('moves calendar links, household preferences and kitchen tools out of settings', () => {
		const old = new DatabaseSync(join(dir, 'old.db'));
		for (const m of MIGRATIONS.slice(0, 10)) applyMigration(old, m);
		old.exec(`INSERT INTO households (id, name) VALUES ('away', 'Away');
			INSERT INTO users (id, email, name, password_hash, username) VALUES ('u1', 'a@x.test', 'A', '!', 'a'), ('u2', 'b@x.test', 'B', '!', 'b');
			INSERT INTO settings (key, value) VALUES ('ical:tokA', 'u1'), ('household:away', '{"lockOtherHouseholds":true}'),
				('tools:home', '{"owned":["wok"],"hideMissing":true}'), ('site:name', '"Home"')`);
		applyMigration(old, MIGRATIONS[10]);
		expect(old.prepare('SELECT id, ical_token FROM users ORDER BY id').all()).toEqual([{ id: 'u1', ical_token: 'tokA' }, { id: 'u2', ical_token: null }]);
		expect(old.prepare('SELECT id, preferences, kitchen_tools FROM households ORDER BY id').all()).toEqual([
			{ id: 'away', preferences: '{"lockOtherHouseholds":true}', kitchen_tools: null },
			{ id: 'home', preferences: '{}', kitchen_tools: '{"owned":["wok"],"hideMissing":true}' }
		]);
		expect(old.prepare('SELECT key FROM settings').all()).toEqual([{ key: 'site:name' }]);
		old.close();
	});
});

describe('calendar links', () => {
	it('turn on, change, show their household’s plan, and turn off', () => {
		const ana = auth.createUser('ana@x.test', 'Ana', 'password1');
		expect(ical.icalToken(ana)).toBeNull();
		const first = ical.rotateIcalToken(ana);
		const second = ical.rotateIcalToken(ana);
		expect(ical.icalOwner(first)).toBeNull();
		expect(ical.icalOwner(second)).toEqual({ householdId: 'home', locale: null });
		run("INSERT INTO meal_plan (id, date, meal, title, household_id) VALUES ('m1', date('now'), 'dinner', 'Leftovers', 'home')");
		expect(ical.mealPlanFeed('home', 'https://x.test')).toContain('SUMMARY:Dinner: Leftovers');
		run("UPDATE meal_plan SET title = ?, note = ? WHERE id = 'm1'", 'Борщ; хліб, сметана', 'Дуже довга примітка про борщ, яка не вміщується в один рядок');
		const feed = ical.mealPlanFeed('home', 'https://x.test', 'uk');
		const unfolded = feed.replaceAll('\r\n ', '');
		expect(unfolded).toContain('SUMMARY:Вечеря: Борщ\\; хліб\\, сметана\r\n');
		expect(unfolded).toContain('в один рядок\r\n');
		expect(feed.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
		ical.clearIcalToken(ana);
		expect(ical.icalOwner(second)).toBeNull();
		expect(ical.icalOwner('')).toBeNull();
	});
});

describe('households', () => {
	it('keep their kitchen tools, unpicked until someone picks them', () => {
		expect(pantry.kitchenTools('home')).toEqual({ picked: false, owned: [], hideMissing: false });
		pantry.setKitchenTools('home', { owned: ['wok'], hideMissing: true });
		expect(pantry.kitchenTools('home')).toEqual({ picked: true, owned: ['wok'], hideMissing: true });
	});

	it('are deleted with what they kept', () => {
		run("INSERT INTO households (id, name) VALUES ('gone', 'Gone')");
		households.setHouseholdPreferences('gone', { ...households.householdPreferences('gone'), lockOtherHouseholds: true });
		expect(households.householdPreferences('gone').lockOtherHouseholds).toBe(true);
		run("INSERT INTO shopping_lists (id, name, household_id) VALUES ('l1', 'List', 'gone')");
		run("INSERT INTO shopping_items (id, list_id, food) VALUES ('i1', 'l1', 'Milk')");
		run("INSERT INTO pantry_items (id, food, household_id) VALUES ('p1', 'Rice', 'gone')");
		households.deleteHousehold('gone');
		expect(get("SELECT 1 FROM households WHERE id = 'gone'")).toBeUndefined();
		expect(get("SELECT 1 FROM shopping_items WHERE id = 'i1'")).toBeUndefined();
		expect(get("SELECT 1 FROM pantry_items WHERE id = 'p1'")).toBeUndefined();
		expect(households.householdPreferences('gone').lockOtherHouseholds).toBe(false);
	});
});
