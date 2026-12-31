import { dietsWithin, isAllergen } from '$lib/diet';
import { NUTRIENTS, type NutrientLimits } from '$lib/costing';
import { all } from './db';
import { jsonList } from './json';

/**
 * Which recipes match: the one place that turns a filter into SQL on recipes `r`.
 * The library, cookbooks, the explore pages, the API and meal-plan rules all describe
 * what they want as a RecipeFilter; several filters together must all match.
 */

/** Recipes anyone may see without an account: those with a share link (the Public setting). */
export const PUBLIC_RECIPE = 'r.share_token IS NOT NULL';

/** Recipe `r` is in the trash, or isn't. Every query that lists recipes leaves trashed ones out. */
export const TRASHED = 'r.deleted_at IS NOT NULL';
export const NOT_TRASHED = 'r.deleted_at IS NULL';

/** Whether household `col` keeps a separate library (see libraryVisible in households.ts). */
export const SEPARATE_LIBRARY = (col: string) => `coalesce((SELECT json_extract(h.preferences, '$.separateLibrary') FROM households h WHERE h.id = ${col}), 0)`;

/** Recipe `r` may be seen by the household in column `col`, for joins from what belongs to one (its plan, its lists). */
export const VISIBLE_TO = (col: string) => `(r.household_id IS ${col} OR (NOT ${SEPARATE_LIBRARY(col)} AND NOT ${SEPARATE_LIBRARY('r.household_id')}))`;

/** Recipes `r` that people in household `?` (given twice) may see: their own, and others' unless either side keeps a separate library. */
const VISIBLE_RECIPE = `(r.household_id IS ? OR (NOT ${SEPARATE_LIBRARY('?')} AND NOT ${SEPARATE_LIBRARY('r.household_id')}))`;

/** Everything a food goes by: as typed, and the name, plural and other names of the records it names. */
function foodNames(food: string): string[] {
	const records = all<{ name: string; plural: string | null; aliases: string }>(
		`SELECT f.name, f.plural, f.aliases FROM foods f WHERE f.name = ? OR f.plural = ? COLLATE NOCASE
		 OR EXISTS (SELECT 1 FROM json_each(f.aliases) a WHERE a.value = ? COLLATE NOCASE)`, food, food, food
	);
	return [...new Set([food, ...records.flatMap((f) => [f.name, f.plural ?? '', ...jsonList(f.aliases)])])].filter(Boolean);
}

/**
 * Whether recipe `r` has an ingredient line of a food, by any of its names. The names are looked up once, here,
 * so the query finds the lines through the index on food instead of comparing each line with every food record.
 */
const hasFood = (names: string[]) => `r.id IN (SELECT i.recipe_id FROM recipe_ingredients i WHERE i.food COLLATE NOCASE IN (${placeholders(names.length)}))`;

const HAS_TERM = 'EXISTS (SELECT 1 FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = r.id AND t.kind = ? AND t.slug = ?)';

const SEARCH = `(r.name LIKE ? OR r.description LIKE ? OR EXISTS (SELECT 1 FROM recipe_ingredients i WHERE i.recipe_id = r.id AND (i.food LIKE ? OR i.note LIKE ?))
	OR EXISTS (SELECT 1 FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = r.id AND t.name LIKE ?))`;

const MINUTES = 'coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes, r.cook_minutes, r.prep_minutes)';

export interface RecipeFilter {
	/** Text to find in the name, description, ingredient lines or term names */
	q?: string | null;
	/** Words that must each be found somewhere, any spelling in a group counting for it (see fuzzy.ts) */
	words?: string[][];
	/** Term slugs and food names. A recipe matches with any of a kind's values; all of them with that kind's *All flag, or requireAll */
	categories?: string[];
	tags?: string[];
	tools?: string[];
	/** Food names: plurals and other names of the same food record count */
	foods?: string[];
	requireAll?: boolean;
	categoriesAll?: boolean;
	tagsAll?: boolean;
	toolsAll?: boolean;
	foodsAll?: boolean;
	/** Foods a recipe must not have */
	excludeFoods?: string[];
	/** Recipes added by these households */
	households?: string[];
	maxMinutes?: number | null;
	/** Only these recipes (an empty list matches none) */
	ids?: string[];
	/** Recipes this person marked as favorite. Null matches none: someone without an account has no favorites. */
	favoritedBy?: string | null;
	/** Only recipes with the Public setting on */
	publicOnly?: boolean;
	/** Only recipes people in this household may see */
	visibleTo?: string | null;
	/** Recipes that fit this diet (vegetarian includes vegan ones) */
	diet?: import('$lib/diet').Diet;
	/** Allergens a recipe must not have */
	without?: string[];
	/** Nutrition per serving within these limits; recipes whose nutrition isn't known never match */
	nutrition?: NutrientLimits;
	/** Recipes in the trash instead of the library. Without it (in any of the filters) trashed recipes never match */
	trashed?: boolean;
}

export interface RecipeWhere {
	/** Conditions on `r`, joined with AND; at least whether it's in the trash */
	sql: string;
	params: unknown[];
}

const placeholders = (n: number) => Array(n).fill('?').join(',') || "''";

function conditions(f: RecipeFilter, where: string[], params: unknown[]) {
	const q = f.q?.trim().replace(/[%_]/g, '');
	if (q) {
		where.push(SEARCH);
		params.push(...Array(5).fill(`%${q}%`));
	}
	for (const group of f.words ?? []) {
		where.push('(' + (group.map(() => SEARCH).join(' OR ') || '0') + ')');
		for (const w of group) params.push(...Array(5).fill(`%${w.replace(/[%_]/g, '')}%`));
	}
	for (const [kind, values, all] of [
		['category', f.categories, f.categoriesAll],
		['tag', f.tags, f.tagsAll],
		['tool', f.tools, f.toolsAll]
	] as const) {
		const v = [...new Set(values ?? [])];
		if (!v.length) continue;
		where.push('(' + v.map(() => HAS_TERM).join((all ?? f.requireAll) ? ' AND ' : ' OR ') + ')');
		for (const x of v) params.push(kind, x);
	}
	const foods = [...new Set(f.foods ?? [])];
	if (foods.length) {
		const names = foods.map(foodNames);
		where.push('(' + names.map(hasFood).join((f.foodsAll ?? f.requireAll) ? ' AND ' : ' OR ') + ')');
		params.push(...names.flat());
	}
	for (const x of new Set(f.excludeFoods ?? [])) {
		const names = foodNames(x);
		where.push(`NOT ${hasFood(names)}`);
		params.push(...names);
	}
	if (f.households?.length) {
		where.push(`r.household_id IN (${placeholders(f.households.length)})`);
		params.push(...f.households);
	}
	if (f.maxMinutes) {
		where.push(`${MINUTES} <= ?`);
		params.push(f.maxMinutes);
	}
	if (f.ids) {
		where.push(`r.id IN (${placeholders(f.ids.length)})`);
		params.push(...f.ids);
	}
	if (f.favoritedBy !== undefined) {
		where.push('EXISTS (SELECT 1 FROM user_recipes ur WHERE ur.recipe_id = r.id AND ur.user_id = ? AND ur.favorite = 1)');
		params.push(f.favoritedBy ?? '');
	}
	if (f.diet) {
		const ok = dietsWithin(f.diet);
		// Only when every ingredient is known: a food nobody has vouched for isn't vegan.
		where.push(`r.diet IN (${placeholders(ok.length)}) AND json_array_length(r.unknown_foods, '$.diet') = 0`);
		params.push(...ok);
	}
	const without = [...new Set(f.without ?? [])].filter(isAllergen);
	if (without.length) {
		where.push(`NOT EXISTS (SELECT 1 FROM json_each(r.allergens) a WHERE a.value IN (${placeholders(without.length)})) AND json_array_length(r.unknown_foods, '$.allergens') = 0`);
		params.push(...without);
	}
	for (const k of NUTRIENTS) {
		const { min, max } = f.nutrition?.[k] ?? {};
		if (min != null) { where.push(`json_extract(r.nutrients, '$.${k}') >= ?`); params.push(min); }
		if (max != null) { where.push(`json_extract(r.nutrients, '$.${k}') <= ?`); params.push(max); }
	}
	if (f.publicOnly) where.push(PUBLIC_RECIPE);
	if (f.visibleTo) {
		where.push(VISIBLE_RECIPE);
		params.push(f.visibleTo, f.visibleTo);
	}
}

/** The SQL for recipes `r` that match every one of the filters. */
export function recipeWhere(...filters: (RecipeFilter | null | undefined)[]): RecipeWhere {
	const where: string[] = [];
	const params: unknown[] = [];
	for (const f of filters) if (f) conditions(f, where, params);
	where.push(filters.some((f) => f?.trashed) ? TRASHED : NOT_TRASHED);
	return { sql: where.join(' AND '), params };
}
