export interface Ingredient {
	section?: string | null;
	quantity?: number | null;
	unit?: string | null;
	food?: string | null;
	note?: string | null;
	originalText?: string | null;
}

export interface Step {
	section?: string | null;
	text: string;
	timerSeconds?: number | null;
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
