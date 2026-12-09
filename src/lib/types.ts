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
}

export interface RecipeSettings {
	/** Only the creator or an admin can edit or delete */
	locked?: boolean;
	/** Show ingredients as written, without scaling */
	disableAmounts?: boolean;
	hideNutrition?: boolean;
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
	rating: number | null;
	favorite: boolean;
	lastMade: string | null;
	createdAt: string;
	updatedAt: string;
	importSource: string | null;
	settings: RecipeSettings;
	createdBy: string | null;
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

export const MEALS = ['breakfast', 'lunch', 'dinner', 'side', 'dessert', 'snack', 'drink'] as const;
export type Meal = (typeof MEALS)[number];
