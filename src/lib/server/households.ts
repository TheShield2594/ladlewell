import { all, get, run, tx } from './db';
import { RECIPE_SWITCHES, type HouseholdPreferences, type RecipeSwitch } from '$lib/types';

/** Defaults that match how recipes behaved before households had preferences. */
const RECIPE_DEFAULTS: Record<RecipeSwitch, boolean> = {
	public: false, showAssets: true, landscapeView: false, disableComments: false, disableAmounts: false, hideNutrition: false, locked: false
};

export const isWeekday = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6;

/** A household's preferences, with defaults for anything it hasn't set. */
export function householdPreferences(householdId: string | null | undefined): HouseholdPreferences {
	let stored: Partial<HouseholdPreferences> = {};
	const row = householdId ? get<{ p: string }>('SELECT preferences AS p FROM households WHERE id = ?', householdId) : undefined;
	try {
		if (row) stored = JSON.parse(row.p);
	} catch {
		/* keep the defaults */
	}
	const defaults = { ...RECIPE_DEFAULTS };
	for (const k of RECIPE_SWITCHES) if (typeof stored.recipeDefaults?.[k] === 'boolean') defaults[k] = stored.recipeDefaults[k];
	return { recipeDefaults: defaults, lockOtherHouseholds: !!stored.lockOtherHouseholds, separateLibrary: !!stored.separateLibrary, weekStart: isWeekday(stored.weekStart) ? stored.weekStart : 1 };
}

/**
 * Whether people in household `viewer` see a recipe or cookbook of household `owner` (null: no household).
 * Their own, always; anyone else's only when neither household keeps a separate library.
 * The SQL twin is VISIBLE_RECIPE in recipe-filter.ts.
 */
export function libraryVisible(owner: string | null | undefined, viewer: string | null | undefined): boolean {
	if (!viewer || owner === viewer) return true;
	return !householdPreferences(viewer).separateLibrary && !householdPreferences(owner).separateLibrary;
}

/** The households whose recipes, lists and so on a change may reach; null: everyone's. */
export type Reach = { households: string[]; unowned: boolean } | null;

/**
 * What someone who tidies up names (Organize) may change them in: their own household and those it shares a library
 * with. Admins, and everyone where no household keeps a separate library, reach everything.
 */
export function reachOf(user: { isAdmin: boolean; householdId: string }): Reach {
	if (user.isAdmin) return null;
	const every = allHouseholds().map((h) => h.id);
	const households = every.filter((h) => libraryVisible(h, user.householdId));
	const unowned = libraryVisible(null, user.householdId);
	return unowned && households.length === every.length ? null : { households, unowned };
}

/**
 * Whether someone may change the food, unit and aisle records. Every household uses the same ones, so once one keeps
 * a separate library, that's for admins.
 */
export const mayEditRecords = (user: { isAdmin: boolean; householdId: string; can: { manage: boolean } }) => user.can.manage && reachOf(user) === null;

/** SQL for rows whose household column `col` is within reach. */
export const within = (reach: Reach, col: string): { sql: string; params: (string | number)[] } =>
	reach
		? { sql: `(${col} IN (SELECT value FROM json_each(?)) OR (${col} IS NULL AND ?))`, params: [JSON.stringify(reach.households), reach.unowned ? 1 : 0] }
		: { sql: '1', params: [] };

export function setHouseholdPreferences(householdId: string, prefs: HouseholdPreferences) {
	run('UPDATE households SET preferences = ? WHERE id = ?', JSON.stringify(prefs), householdId);
}

/** Every household, oldest first. */
export const allHouseholds = () => all<{ id: string; name: string }>('SELECT id, name FROM households ORDER BY created_at');

/** The people in a household, by name. */
export const householdMembers = (householdId: string) =>
	all<{ id: string; name: string }>('SELECT id, name FROM users WHERE household_id = ? ORDER BY name COLLATE NOCASE', householdId);

/** Tables whose rows belong to a household (they predate a foreign key to it). Shopping items go with their lists. */
const HOUSEHOLD_TABLES = ['meal_plan', 'pantry_items', 'meal_rules', 'webhooks', 'invites', 'shopping_lists'] as const;

export const householdExists = (id: string) => !!get('SELECT 1 FROM households WHERE id = ?', id);

export const householdName = (id: string) => get<{ name: string }>('SELECT name FROM households WHERE id = ?', id)?.name ?? '';

export function addHousehold(name: string): string {
	const id = crypto.randomUUID();
	run('INSERT INTO households (id, name) VALUES (?, ?)', id, name.trim().slice(0, 60));
	return id;
}

export function renameHousehold(id: string, name: string) {
	if (name.trim()) run('UPDATE households SET name = ? WHERE id = ?', name.trim().slice(0, 60), id);
}

/**
 * Delete a household with everything it kept; its cookbooks go by foreign key.
 * The first household stays, and so does one people still belong to.
 */
export function deleteHousehold(id: string): 'deleted' | 'first' | 'occupied' {
	if (id === 'home') return 'first';
	if (get('SELECT 1 FROM users WHERE household_id = ?', id)) return 'occupied';
	tx(() => {
		for (const t of HOUSEHOLD_TABLES) run(`DELETE FROM ${t} WHERE household_id = ?`, id);
		run('DELETE FROM households WHERE id = ?', id);
	});
	return 'deleted';
}

/** Households `viewer` may see, oldest first, with how much each holds. */
export function householdSummaries(viewer: { isAdmin: boolean; householdId: string }) {
	const s = viewer.isAdmin ? { where: '', params: [] as string[] } : { where: 'h.id = ?', params: [viewer.householdId] };
	return all<{ id: string; name: string; members: number; meals: number; lists: number }>(
		`SELECT h.id, h.name, (SELECT count(*) FROM users WHERE household_id = h.id) AS members, (SELECT count(*) FROM meal_plan WHERE household_id = h.id) AS meals,
		 (SELECT count(*) FROM shopping_lists WHERE household_id = h.id) AS lists FROM households h ${s.where && `WHERE ${s.where}`} ORDER BY h.created_at`, ...s.params
	);
}
