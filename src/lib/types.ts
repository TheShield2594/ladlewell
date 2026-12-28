export interface Ingredient {
	section?: string | null;
	quantity?: number | null;
	unit?: string | null;
	food?: string | null;
	note?: string | null;
	originalText?: string | null;
	/** Another recipe used as this ingredient (a sub-recipe). Resolved by slug or name when saving. */
	refSlug?: string | null;
	refName?: string | null;
	/** How many batches of that recipe this line uses, where a person set it. Otherwise it's worked out from its yield. */
	refShare?: number | null;
	/** What can stand in for this line, e.g. ["Greek yogurt", "crème fraîche"]. */
	substitutes?: string[] | null;
	/** Import only: the food's own substitutes, stored on the food record if it has none yet. */
	foodSubstitutes?: string[] | null;
	/** Display details from the food and unit records, filled in when a recipe is read. */
	meta?: IngredientMeta;
}

/** How a food and unit are shown, from their records (Organize → Foods / Units). */
export interface IngredientMeta {
	foodPlural?: string | null;
	foodSubstitutes?: string[];
	unitPlural?: string | null;
	unitAbbreviation?: string | null;
	useAbbreviation?: boolean;
	/** A spelling of the unit the metric/US converter knows ("g" for a record "Gramm" with alias "g"). */
	physicalUnit?: string | null;
	/** Show amounts as fractions (½) rather than decimals (0.5). */
	fraction?: boolean;
}

export interface Step {
	section?: string | null;
	text: string;
	timerSeconds?: number | null;
	/** Ingredients this step uses, as indexes into the recipe's ingredient list. Unset = guess from the text. */
	ingredients?: number[] | null;
}

export interface Note {
	title: string;
	text: string;
}

export type Nutrition = Partial<
	Record<
		| 'calories'
		| 'protein'
		| 'fat'
		| 'saturatedFat'
		| 'carbohydrate'
		| 'sugar'
		| 'fiber'
		| 'sodium'
		| 'cholesterol',
		string
	>
>;

/** Everything needed to create or replace a recipe. Importers produce this. */
export interface RecipeDraft {
	name: string;
	description?: string;
	sourceUrl?: string | null;
	prepMinutes?: number | null;
	cookMinutes?: number | null;
	totalMinutes?: number | null;
	servings?: number | null;
	yieldText?: string | null;
	cookTemp?: string | null;
	nutrition?: Nutrition | null;
	ingredients: Ingredient[];
	steps: Step[];
	notes?: Note[];
	tags?: string[];
	categories?: string[];
	tools?: string[];
	createdAt?: string | null;
	settings?: RecipeSettings;
	/** Free-form key/value fields, like Mealie's recipe extras. Left out on an edit: kept as they are. */
	extras?: Record<string, string> | null;
}

export interface RecipeSettings {
	/** Only the creator or an admin can edit or delete */
	locked?: boolean;
	/** Show ingredients as written, without scaling */
	disableAmounts?: boolean;
	hideNutrition?: boolean;
	/** Show the attachments section (on unless turned off) */
	showAssets?: boolean;
	/** A wide photo across the top instead of the plate beside the recipe */
	landscapeView?: boolean;
	/** No notes or comments in the kitchen journal; "I made this" still works */
	disableComments?: boolean;
}

/** The switches a recipe settings form, a household's defaults and the bulk action share. "public" is the share link. */
export const RECIPE_SWITCHES = ['public', 'showAssets', 'landscapeView', 'disableComments', 'disableAmounts', 'hideNutrition', 'locked'] as const;
export type RecipeSwitch = (typeof RECIPE_SWITCHES)[number];

export interface HouseholdPreferences {
	/** Settings new recipes from this household start with */
	recipeDefaults: Record<RecipeSwitch, boolean>;
	/** People in other households can't edit or delete this household's recipes */
	lockOtherHouseholds: boolean;
	/** The household keeps its own recipe library: it sees only its recipes and cookbooks, and no one else sees them */
	separateLibrary: boolean;
	/** The day the meal plan's weeks start on: 0 is Sunday, 1 Monday */
	weekStart: number;
}

export interface Asset {
	id: string;
	name: string;
	mime: string;
	size: number;
}

export interface Recipe extends RecipeDraft {
	id: string;
	slug: string;
	image: string | null;
	description: string;
	notes: Note[];
	tags: string[];
	categories: string[];
	tools: string[];
	extras: Record<string, string>;
	rating: number | null;
	favorite: boolean;
	lastMade: string | null;
	createdAt: string;
	updatedAt: string;
	importSource: string | null;
	settings: RecipeSettings;
	createdBy: string | null;
	/** The household of the person who added it */
	householdId: string | null;
	/** Worked out from its ingredients' names and food records (see $lib/diet): a guide, not a label */
	allergens: import('$lib/diet').Allergen[];
	diet: import('$lib/diet').Diet;
	/** Foods Ladlewell can't judge, so the diet and allergen filters leave this recipe out; null when it lists no ingredients */
	unknownFoods: { allergens: string[]; diet: string[] } | null;
}

export interface RecipeSummary {
	id: string;
	slug: string;
	name: string;
	description: string;
	image: string | null;
	totalMinutes: number | null;
	rating: number | null;
	favorite: boolean;
	tags: string[];
}

/** Most values one library filter (tags, categories, tools or ingredients) takes. */
export const MAX_FILTER = 30;

export const MEALS = ['breakfast', 'lunch', 'dinner', 'side', 'dessert', 'snack', 'drink'] as const;
export type Meal = (typeof MEALS)[number];

/**
 * A change to a shopping list's items. The list page queues these while offline and replays them in order
 * (POST /api/lists/{id}), so each is safe to apply twice.
 */
export type ListOp =
	| { op: 'add'; id: string; text: string }
	| { op: 'check'; id: string; checked: boolean }
	| { op: 'delete'; id: string }
	/** Undo a delete. The server puts back the row it kept; `item` is for the page to show until then. */
	| { op: 'restore'; id: string; item?: import('$lib/server/shopping').ListItem }
	| { op: 'edit'; id: string; text: string }
	| { op: 'aisle'; id: string; aisle: string | null; remember?: boolean }
	| { op: 'order'; ids: string[] }
	| { op: 'removeRecipe'; recipeId: string };
