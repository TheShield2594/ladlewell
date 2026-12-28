import type { Meal, RecipeDraft } from '$lib/types';
import type { CookbookFilter } from '../cookbooks';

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
	journal?: ImportedJournalEntry[];
	attachments?: { name: string; mime: string; bytes: Uint8Array }[];
}

export interface ImportedJournalEntry {
	kind: 'made' | 'comment' | 'note';
	subject: string;
	body: string;
	at: string | null;
	/** Its id in Ladlewell's own export, so importing again knows it even after it was edited here. */
	id?: string;
	/** Written by someone other than the importer: it's kept without an author. */
	byOther?: boolean;
	image?: Uint8Array | null;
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
	/** Meals planned together to repeat have the same one. */
	series?: string | null;
}

export interface ImportedShoppingList {
	name: string;
	/** Store order: aisle names, first to last. */
	labelOrder?: string[];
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

export interface ImportedCookbook {
	name: string;
	description: string;
	filter: CookbookFilter;
	/** Every household saw it, not only the exporter's. */
	shared: boolean;
}

export interface ImportBundle {
	source: string;
	recipes: AsyncIterable<ImportItem> | Iterable<ImportItem>;
	/** Called after recipes, so recipe references can be resolved. */
	extras?: () => Promise<{
		mealPlan?: ImportedMealPlanEntry[];
		shoppingLists?: ImportedShoppingList[];
		pantry?: ImportedPantryItem[];
		cookbooks?: ImportedCookbook[];
	}>;
	warnings?: string[];
}

export interface ImportOptions {
	duplicates: 'skip' | 'update' | 'copy';
	includeMealPlan: boolean;
	includeShopping: boolean;
	includePantry: boolean;
}
