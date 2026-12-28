import type { Meal, RecipeDraft } from '$lib/types';

/** One recipe as an importer hands it over, before it touches the database. */
export interface ImportedRecipe {
	/** Stable id in the source app, used to skip or update on re-import. */
	externalId: string;
	/** Ids earlier versions of an importer (or an earlier file) may have saved this recipe under. They only count together with its name. */
	formerIds?: string[];
	slug?: string | null;
	draft: RecipeDraft;
	/** Bytes, or a function fetching them lazily so huge libraries don't sit in memory. */
	image?: Uint8Array | (() => Promise<Uint8Array | null>) | null;
	rating?: number | null;
	favorite?: boolean;
	journal?: { kind: 'made' | 'comment' | 'note'; subject: string; body: string; at: string | null }[];
}

/** A source item that couldn't be read: logged and counted as failed, never saved. */
export interface ImportFailure {
	failed: string;
}

/** What an importer yields for each recipe it finds. */
export type ImportItem = ImportedRecipe | ImportFailure;

export const isFailure = (item: ImportItem): item is ImportFailure => 'failed' in item;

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
	recipes: AsyncIterable<ImportItem> | Iterable<ImportItem>;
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
