import { all, get, run, tx } from './db';
import { RECIPE_SWITCHES, type HouseholdPreferences, type RecipeSwitch } from '$lib/types';

/** Defaults that match how recipes behaved before households had preferences. */
const RECIPE_DEFAULTS: Record<RecipeSwitch, boolean> = {
	public: false, showAssets: true, landscapeView: false, disableComments: false, disableAmounts: false, hideNutrition: false, locked: false
};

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
	return { recipeDefaults: defaults, lockOtherHouseholds: !!stored.lockOtherHouseholds };
}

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

/** Delete a household that no one belongs to any more, with everything it kept. Its cookbooks go by foreign key. */
export function deleteHousehold(id: string) {
	tx(() => {
		for (const t of HOUSEHOLD_TABLES) run(`DELETE FROM ${t} WHERE household_id = ?`, id);
		run('DELETE FROM households WHERE id = ?', id);
	});
}
