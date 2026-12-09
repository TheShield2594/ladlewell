import type { Meal, RecipeDraft } from '$lib/types';

/** One recipe as an importer hands it over, before it touches the database. */
export interface ImportedRecipe {
	/** Stable id in the source app, used to skip or update on re-import. */
	externalId: string;
	slug?: string | null;
	draft: RecipeDraft;
	/** Bytes, or a function fetching them lazily so huge libraries don't sit in memory. */
	image?: Uint8Array | (() => Promise<Uint8Array | null>) | null;
	rating?: number | null;
	favorite?: boolean;
	/** Set when the source item couldn't be read; logged and counted as failed. */
	error?: string;
	journal?: { kind: 'made' | 'comment' | 'note'; subject: string; body: string; at: string | null }[];
}

export interface ImportedMealPlanEntry {
	date: string;
	meal: Meal;
	recipeExternalId?: string | null;
	title: string;
	note: string;
	scale?: number;
}

export interface ImportedShoppingList {
	name: string;
	items: { quantity: number | null; unit: string | null; food: string | null; note: string | null; checked: boolean; aisle: string | null }[];
}

export interface ImportedPantryItem {
	food: string;
	quantity: number | null;
	unit: string | null;
	minimumQuantity: number | null;
	location: string | null;
	expiresOn: string | null;
	note: string | null;
}

export interface ImportBundle {
	source: string;
	recipes: AsyncIterable<ImportedRecipe> | Iterable<ImportedRecipe>;
	/** Called after recipes, so recipe references can be resolved. */
	extras?: () => Promise<{
		mealPlan?: ImportedMealPlanEntry[];
		shoppingLists?: ImportedShoppingList[];
		pantry?: ImportedPantryItem[];
	}>;
	warnings?: string[];
}

export interface ImportOptions {
	duplicates: 'skip' | 'update' | 'copy';
	includeMealPlan: boolean;
	includeShopping: boolean;
	includePantry: boolean;
}
