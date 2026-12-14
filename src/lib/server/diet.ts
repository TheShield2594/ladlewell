import { all, get, run, tx } from './db';
import { foodRecord, foodsVersion } from './foods';
import { combineProfiles, guessFood, isAllergen, isDiet, type DietProfile } from '$lib/diet';

/**
 * Each recipe keeps the allergens and diet of its ingredients (recipes.allergens, recipes.diet) so the
 * library can filter by them. They're refreshed when a recipe is saved, and all at once when food records
 * change (which can change any recipe's) or on the first use after a start.
 */

/** A food's profile: its record's, where it says, otherwise worked out from all the names it goes by. */
export function foodProfile(name: string): DietProfile {
	const r = foodRecord(name);
	const guess = guessFood([r?.name ?? name, name, r?.plural ?? '', ...(r?.aliases ?? [])].filter(Boolean).join(' ; '));
	return { allergens: r?.allergens ?? guess.allergens, diet: r?.diet ?? guess.diet };
}

type Line = { food: string | null; original_text: string | null };

/** What a list of ingredient lines adds up to. A line without a parsed food is read from its text. */
export const profileOf = (lines: Line[]) =>
	combineProfiles(lines.map((l) => l.food?.trim() || l.original_text?.trim()).filter((s): s is string => !!s).map(foodProfile));

function store(recipeId: string) {
	const p = profileOf(all<Line>('SELECT food, original_text FROM recipe_ingredients WHERE recipe_id = ?', recipeId));
	run('UPDATE recipes SET allergens = ?, diet = ? WHERE id = ?', JSON.stringify(p.allergens), p.diet, recipeId);
}

let refreshedAt = -1;

/** Refresh one recipe's stored profile (after its ingredients changed). */
export function refreshProfile(recipeId: string) {
	ensureProfiles();
	store(recipeId);
}

/** Refresh every recipe's stored profile if food records changed since the last time (or this is the first use). */
export function ensureProfiles() {
	if (refreshedAt === foodsVersion) return;
	refreshedAt = foodsVersion;
	tx(() => {
		for (const { id } of all<{ id: string }>('SELECT id FROM recipes')) store(id);
	});
}

/** A recipe's stored profile. */
export function storedProfile(recipeId: string): DietProfile {
	ensureProfiles();
	const r = get<{ allergens: string; diet: string | null }>('SELECT allergens, diet FROM recipes WHERE id = ?', recipeId);
	const allergens = (JSON.parse(r?.allergens ?? '[]') as string[]).filter(isAllergen);
	return { allergens, diet: isDiet(r?.diet) ? r.diet : 'vegan' };
}
