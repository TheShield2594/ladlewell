import { get, run } from './db';
import { RECIPE_SWITCHES, type HouseholdPreferences, type RecipeSwitch } from '$lib/types';

/** Site-wide settings live in the key/value table under "site:" keys. */
export function getSetting<T>(key: string, fallback: T): T {
	const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', `site:${key}`);
	if (!row) return fallback;
	try {
		return JSON.parse(row.value) as T;
	} catch {
		return fallback;
	}
}

export function setSetting(key: string, value: unknown) {
	run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', `site:${key}`, JSON.stringify(value));
}

export interface SiteSettings {
	name: string;
	allowSignup: boolean;
	backupEveryHours: number;
	backupKeep: number;
	/** Anyone can browse recipes marked public, and public cookbooks, under /explore without signing in */
	publicExplore: boolean;
	/** Wrong passwords in a row before an account is locked; 0 turns the lockout off */
	lockoutAttempts: number;
	lockoutMinutes: number;
}

export const siteSettings = (): SiteSettings => ({
	name: getSetting('name', 'Ladlewell'),
	allowSignup: getSetting('allowSignup', false),
	backupEveryHours: getSetting('backupEveryHours', 24),
	backupKeep: getSetting('backupKeep', 7),
	publicExplore: getSetting('publicExplore', false),
	lockoutAttempts: getSetting('lockoutAttempts', 5),
	lockoutMinutes: getSetting('lockoutMinutes', 30)
});

export const randomToken = (bytes = 24) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');

/** Defaults that match how recipes behaved before households had preferences. */
const RECIPE_DEFAULTS: Record<RecipeSwitch, boolean> = {
	public: false, showAssets: true, landscapeView: false, disableComments: false, disableAmounts: false, hideNutrition: false, locked: false
};

/** A household's preferences, stored under "household:<id>". */
export function householdPreferences(householdId: string | null | undefined): HouseholdPreferences {
	let stored: Partial<HouseholdPreferences> = {};
	const row = householdId ? get<{ value: string }>('SELECT value FROM settings WHERE key = ?', `household:${householdId}`) : undefined;
	try {
		if (row) stored = JSON.parse(row.value);
	} catch {
		/* keep the defaults */
	}
	const defaults = { ...RECIPE_DEFAULTS };
	for (const k of RECIPE_SWITCHES) if (typeof stored.recipeDefaults?.[k] === 'boolean') defaults[k] = stored.recipeDefaults[k];
	return { recipeDefaults: defaults, lockOtherHouseholds: !!stored.lockOtherHouseholds };
}

export function setHouseholdPreferences(householdId: string, prefs: HouseholdPreferences) {
	run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', `household:${householdId}`, JSON.stringify(prefs));
}
