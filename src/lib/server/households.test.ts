import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const { householdPreferences, setHouseholdPreferences } = await import('./households');
const journal = await import('./journal');

run("INSERT INTO households (id, name) VALUES ('away', 'Away')");
const ana = auth.createUser('ana@x.test', 'Ana', 'password1', false, 'home');
const ben = auth.createUser('ben@x.test', 'Ben', 'password1', false, 'away', undefined, 'Benji');
const boss = auth.createUser('boss@x.test', 'Boss', 'password1', true, 'away');
const user = (id: string) => {
	const u = get<{ is_admin: number; household_id: string }>('SELECT is_admin, household_id FROM users WHERE id = ?', id)!;
	return { id, isAdmin: !!u.is_admin, householdId: u.household_id };
};

describe('user names', () => {
	it('gives everyone a unique one and signs in by it or by email', () => {
		const anaName = get<{ username: string }>('SELECT username FROM users WHERE id = ?', ana)!.username;
		expect(anaName).toBe('ana');
		expect(auth.createUser('ana@y.test', 'Other Ana', 'password1') && get<{ n: number }>("SELECT count(*) AS n FROM users WHERE username LIKE 'ana%'")!.n).toBe(2);
		expect(auth.findLogin('BENJI')?.id).toBe(ben);
		expect(auth.findLogin('ben@x.test')?.id).toBe(ben);
		expect(auth.findLogin('nobody')).toBeUndefined();
	});

	it('refuses names that are taken or malformed', () => {
		expect(auth.usernameProblem('benji', 'en')).toMatch(/taken/);
		expect(auth.usernameProblem('benji', 'en', ben)).toBeNull();
		expect(auth.usernameProblem('a@b', 'en')).toMatch(/letters/);
		expect(auth.usernameProblem('x', 'en')).toMatch(/letters/);
		expect(auth.usernameProblem('', 'en')).toBeNull();
	});
});

describe('recipe settings', () => {
	it('starts new recipes from their household’s defaults, including a share link for public', () => {
		const prefs = householdPreferences('away');
		setHouseholdPreferences('away', { ...prefs, recipeDefaults: { ...prefs.recipeDefaults, public: true, landscapeView: true, showAssets: false } });
		const { id } = recipes.saveRecipe({ name: 'Away stew', ingredients: [], steps: [] }, { userId: ben });
		const r = recipes.getRecipe(id)!;
		expect(r.householdId).toBe('away');
		expect(recipes.recipeSwitches(r)).toMatchObject({ public: true, landscapeView: true, showAssets: false, locked: false });
		// Settings a recipe brings with it win over the defaults.
		const { id: id2 } = recipes.saveRecipe({ name: 'Imported', ingredients: [], steps: [], settings: { showAssets: true } }, { userId: ben });
		expect(recipes.recipeSwitches(recipes.getRecipe(id2)!).showAssets).toBe(true);
	});

	it('changes some switches and leaves the rest', () => {
		const { id } = recipes.saveRecipe({ name: 'Home soup', ingredients: [], steps: [] }, { userId: ana });
		expect(recipes.recipeSwitches(recipes.getRecipe(id)!)).toMatchObject({ public: false, showAssets: true });
		recipes.applySwitches(id, { public: true, disableComments: true });
		recipes.applySwitches(id, { hideNutrition: true });
		const sw = recipes.recipeSwitches(recipes.getRecipe(id)!);
		expect(sw).toMatchObject({ public: true, disableComments: true, hideNutrition: true, showAssets: true });
		const token = recipes.shareToken(id)!;
		recipes.applySwitches(id, { public: false });
		expect(recipes.shareToken(id)).toBeNull();
		expect(recipes.recipeByShareToken(token)).toBeNull();
	});

	it('locks a household’s recipes against other households when it asks to', () => {
		const { id } = recipes.saveRecipe({ name: 'Home pie', ingredients: [], steps: [] }, { userId: ana });
		const pie = () => recipes.getRecipe(id)!;
		expect(recipes.canEdit(pie(), user(ben))).toBe(true);
		setHouseholdPreferences('home', { ...householdPreferences('home'), lockOtherHouseholds: true });
		expect(recipes.canEdit(pie(), user(ben))).toBe(false);
		expect(recipes.canEdit(pie(), user(boss))).toBe(true);
		expect(recipes.canEdit(pie(), user(ana))).toBe(true);
		setHouseholdPreferences('home', { ...householdPreferences('home'), lockOtherHouseholds: false });
	});
});

describe('timeline', () => {
	const { id: rid } = recipes.saveRecipe({ name: 'Timeline tart', ingredients: [], steps: [] }, { userId: ana });

	it('dates "I made this" on the chosen day, or now for today', () => {
		expect(journal.journalTime('2024-03-05')).toBe('2024-03-05 12:00:00');
		expect(journal.journalTime(new Date().toISOString().slice(0, 10))).toBeNull();
		expect(journal.journalTime('2999-01-01')).toBeNull();
		expect(journal.journalTime('2024-02-30')).toBeNull();
		expect(journal.journalTime('')).toBeNull();
	});

	it('takes the chosen day as the reader’s own', () => {
		vi.useFakeTimers({ now: new Date('2026-06-10T20:00:00Z'), toFake: ['Date'] });
		try {
			// Auckland (UTC+12) is already on the 11th: that's now, and the 10th is a past day there.
			expect(journal.journalTime('2026-06-11', -720)).toBeNull();
			expect(journal.journalTime('2026-06-10', -720)).toBe('2026-06-10 00:00:00');
			expect(journal.journalTime('2026-06-09', -780)).toBe('2026-06-08 23:00:00');
			// Los Angeles (UTC-7) is still on the 10th.
			expect(journal.journalTime('2026-06-10', 420)).toBeNull();
			expect(journal.journalTime('2026-06-09', 420)).toBe('2026-06-09 19:00:00');
		} finally {
			vi.useRealTimers();
		}
	});

	it('moves an entry by the days it was moved in the form, and not at all when the day is the same', () => {
		const at = (id: string) => get<{ at: string }>('SELECT at FROM journal WHERE id = ?', id)!.at;
		const id = journal.addEntry(rid, ana, 'made', 'Made this', '');
		// 9 pm on 4 March in Los Angeles.
		run("UPDATE journal SET at = '2024-03-05 05:00:00' WHERE id = ?", id);
		journal.updateEntry(id, user(ana), { body: 'Same day', day: '2024-03-04', dayWas: '2024-03-04' });
		expect(at(id)).toBe('2024-03-05 05:00:00');
		journal.updateEntry(id, user(ana), { day: '2024-03-02', dayWas: '2024-03-04' });
		expect(at(id)).toBe('2024-03-03 05:00:00');
		// Never into the future.
		journal.updateEntry(id, user(ana), { day: '2999-01-01', dayWas: '2024-03-02' });
		expect(Date.parse(at(id).replace(' ', 'T') + 'Z')).toBeLessThanOrEqual(Date.now());
		journal.deleteEntry(id, user(ana));
	});

	it('shows the household’s entries, and lets only their authors or admins change them', () => {
		const mine = journal.addEntry(rid, ana, 'made', 'Made this', 'Crisp', { day: '2024-03-05' });
		const theirs = journal.addEntry(rid, ben, 'comment', 'Ben', 'Too sweet');
		const home = journal.householdTimeline('home', user(ana));
		expect(home.items.map((e) => e.id)).toEqual([mine]);
		expect(home.items[0]).toMatchObject({ at: '2024-03-05 12:00:00', canChange: true, recipe: { name: 'Timeline tart' } });
		expect(journal.householdTimeline('away', user(ben)).items.map((e) => e.id)).toEqual([theirs]);
		expect(journal.householdTimeline('home', user(ana), { kind: 'comment' }).total).toBe(0);
		expect(journal.householdTimeline('home', user(ana), { from: '2024-04-01' }).total).toBe(0);

		expect(journal.updateEntry(mine, user(ben), { body: 'nope' })).toBe(false);
		expect(journal.updateEntry(mine, user(ana), { body: 'Very crisp', day: '2024-03-07' })).toBe(true);
		expect(get('SELECT body, at FROM journal WHERE id = ?', mine)).toEqual({ body: 'Very crisp', at: '2024-03-07 12:00:00' });
		expect(journal.deleteEntry(theirs, user(ana))).toBe(false);
		expect(journal.deleteEntry(theirs, user(boss))).toBe(true);
	});
});
