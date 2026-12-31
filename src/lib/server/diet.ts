import { all, get, run, tx } from './db';
import { foodRecord, foodsChanged, foodsRefreshed, foodsVersion, key } from './foods';
import { libraryVisible } from './households';
import { nutrientsPerServing } from '$lib/costing';
import { recipeEstimate } from './costing';
import { combineProfiles, guessFood, isAllergen, isDiet, recognised, type DietProfile } from '$lib/diet';

/**
 * Each recipe keeps the allergens and diet of its ingredients (recipes.allergens, recipes.diet) and its
 * nutrition per serving (recipes.nutrients) so the library can filter by them. They're refreshed when a
 * recipe is saved, when a record of one of its foods changes, and all at once on the first use after a start or
 * when units change.
 */

/**
 * Remembers what `work` finds out about a food name until food records change: a library's recipes share most
 * of their foods, and reading a name is the slow part of saving one.
 */
function remembered<T>(work: (name: string) => T): (name: string) => T {
	const known = new Map<string, T>();
	let version = foodsVersion;
	return (name) => {
		// Lines without a parsed food are looked up by their whole text, so there's no end to the names.
		if (version !== foodsVersion || known.size >= 10_000) known.clear();
		version = foodsVersion;
		let found = known.get(name);
		if (found === undefined) known.set(name, (found = work(name)));
		return found;
	};
}

/** A food's profile: its record's, where it says, otherwise worked out from all the names it goes by. */
export const foodProfile = remembered((name): DietProfile => {
	const r = foodRecord(name);
	const guess = guessFood([r?.name ?? name, name, r?.plural ?? '', ...(r?.aliases ?? [])].filter(Boolean).join(' ; '));
	return { allergens: r?.allergens ?? guess.allergens, diet: r?.diet ?? guess.diet };
});

/** Foods nothing is known about: their names, for allergens and for diet (a record may say one and not the other). */
export interface UnknownFoods {
	allergens: string[];
	diet: string[];
}

const anyNameRecognised = remembered((name) => {
	const r = foodRecord(name);
	return [name, r?.name, r?.plural, ...(r?.aliases ?? [])].some((n) => !!n && recognised(n));
});

/** What isn't known about a food. One name we recognise is enough (the others mean the same thing), unless only a record will do. */
function unknownOf(name: string, recordOnly = false): { allergens: boolean; diet: boolean } {
	const r = foodRecord(name);
	const known = !recordOnly && anyNameRecognised(name);
	return { allergens: !r?.allergens && !known, diet: !r?.diet && !known };
}

type Line = { food: string | null; original_text: string | null; ref_recipe_id?: string | null };

/** What a list of ingredient lines adds up to. A line without a parsed food is read from its text. */
export const profileOf = (lines: Line[], subRecipe: (id: string) => DietProfile | null = () => null) =>
	combineProfiles(
		lines.flatMap((l) => {
			// A line that uses another recipe brings that recipe's profile.
			const sub = l.ref_recipe_id ? subRecipe(l.ref_recipe_id) : null;
			if (sub) return [sub];
			const text = l.food?.trim() || l.original_text?.trim();
			return text ? [foodProfile(text)] : [];
		})
	);

const linesOf = (recipeId: string) => all<Line>('SELECT food, original_text, ref_recipe_id FROM recipe_ingredients WHERE recipe_id = ?', recipeId);

const ownerOf = (recipeId: string) => get<{ h: string | null }>('SELECT household_id AS h FROM recipes WHERE id = ?', recipeId)?.h ?? null;

type Computed = DietProfile & { unknown: UnknownFoods | null };

/** Work out a recipe's profile, sub-recipes included: each once (`done`), and not again inside itself (`open`), so a loop of links ends. `viewer` is the household of the recipe it's for. */
function compute(recipeId: string, viewer: string | null, done = new Map<string, Computed>(), open = new Set<string>()): Computed {
	open.add(recipeId);
	const lines = linesOf(recipeId);
	const unknown = { allergens: new Set<string>(), diet: new Set<string>() };
	const empty = new Set<string>();
	let read = 0;
	const add = (u: UnknownFoods) => {
		for (const n of u.allergens) unknown.allergens.add(n);
		for (const n of u.diet) unknown.diet.add(n);
	};
	const profile = profileOf(lines, (id) => {
		if (open.has(id)) return null;
		// Another household's recipe that this one's may no longer see says nothing about what's in it.
		if (!libraryVisible(ownerOf(id), viewer)) return void empty.add(id), null;
		const sub = done.get(id) ?? compute(id, viewer, done, open);
		// A sub-recipe with nothing to judge leaves its line unknown, however familiar its name sounds.
		if (!sub.unknown) return void empty.add(id), null;
		read++;
		add(sub.unknown);
		return sub;
	});
	for (const l of lines) {
		const text = l.food?.trim() || l.original_text?.trim();
		if (!text || (l.ref_recipe_id && !empty.has(l.ref_recipe_id))) continue;
		read++;
		const u = unknownOf(text, !!l.ref_recipe_id);
		add({ allergens: u.allergens ? [text] : [], diet: u.diet ? [text] : [] });
	}
	const result = { ...profile, unknown: read ? { allergens: [...unknown.allergens], diet: [...unknown.diet] } : null };
	open.delete(recipeId);
	done.set(recipeId, result);
	return result;
}

function nutrients(recipeId: string) {
	const r = get<{ nutrition: string | null; servings: number | null; householdId: string | null }>('SELECT nutrition, servings, household_id AS householdId FROM recipes WHERE id = ?', recipeId);
	return nutrientsPerServing(r?.nutrition ? JSON.parse(r.nutrition) : null, () =>
		recipeEstimate({ id: recipeId, servings: r?.servings, householdId: r?.householdId ?? null })
	);
}

function store(recipeId: string) {
	const p = compute(recipeId, ownerOf(recipeId));
	const n = nutrients(recipeId);
	run('UPDATE recipes SET allergens = ?, diet = ?, unknown_foods = ?, nutrients = ? WHERE id = ?', JSON.stringify(p.allergens), p.diet, p.unknown && JSON.stringify(p.unknown), n && JSON.stringify(n), recipeId);
}

let refreshedAt = -1;

/** Refresh one recipe's stored profile (after its ingredients changed), and the recipes that use it. */
export function refreshProfile(recipeId: string) {
	ensureProfiles();
	tx(() => withParents([recipeId]).forEach(store));
}

/** These recipes, the ones that use them, the ones that use those, and so on. */
function withParents(ids: Iterable<string>): Set<string> {
	const found = new Set(ids);
	// A set hands out what's added to it while it's being gone through.
	for (const id of found)
		for (const { recipe_id } of all<{ recipe_id: string }>('SELECT DISTINCT recipe_id FROM recipe_ingredients WHERE ref_recipe_id = ?', id)) found.add(recipe_id);
	return found;
}

/** The recipes with a line that names one of these foods, read as `compute` reads it. */
const recipesNaming = (foods: ReadonlySet<string>) =>
	all<Line & { recipe_id: string }>('SELECT DISTINCT recipe_id, food, original_text FROM recipe_ingredients')
		.filter((l) => foods.has(key(l.food?.trim() || l.original_text || '')))
		.map((l) => l.recipe_id);

/** Refresh the stored profiles of the recipes whose foods changed since the last time (all of them on the first use). */
export function ensureProfiles() {
	if (refreshedAt === foodsVersion) return;
	const version = foodsVersion;
	const changed = foodsChanged();
	if (!changed) tx(() => all<{ id: string }>('SELECT id FROM recipes').forEach(({ id }) => store(id)));
	else if (changed.size) tx(() => withParents(recipesNaming(changed)).forEach(store));
	foodsRefreshed();
	// Only once it worked: a failed refresh is tried again next time.
	refreshedAt = version;
}

/** A recipe's stored profile. */
export function storedProfile(recipeId: string): DietProfile & { unknownFoods: UnknownFoods | null } {
	ensureProfiles();
	const r = get<{ allergens: string; diet: string | null; unknown_foods: string | null }>('SELECT allergens, diet, unknown_foods FROM recipes WHERE id = ?', recipeId);
	const allergens = (JSON.parse(r?.allergens ?? '[]') as string[]).filter(isAllergen);
	return { allergens, diet: isDiet(r?.diet) ? r.diet : 'vegan', unknownFoods: r?.unknown_foods ? JSON.parse(r.unknown_foods) : null };
}
