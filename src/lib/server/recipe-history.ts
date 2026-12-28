import { all, get, run, tx } from './db';
import { removeImage } from './images';
import type { Recipe, RecipeDraft } from '$lib/types';

/**
 * What a recipe was before each edit. saveRecipe keeps a version of what it's about to replace, whoever saves it (the
 * editor, the ingredient page, the API, an import). Settings, ratings, the journal and attachments aren't part of it.
 */

/** How many earlier versions a recipe keeps. */
export const KEEP_VERSIONS = 20;

/** An ingredient's sub-recipe is kept by id too: its name and address may change before the version is needed. */
type KeptIngredient = RecipeDraft['ingredients'][number] & { refId?: string };
export type VersionData = Omit<RecipeDraft, 'ingredients' | 'settings' | 'createdAt'> & { ingredients: KeptIngredient[] };

export interface RecipeVersion {
	id: number;
	/** When the edit that replaced this version was made, and by whom if that's known. */
	editedAt: string;
	editedBy: string | null;
	image: string | null;
	data: VersionData;
}

/** The part of a recipe a version holds. */
function contentOf(r: Recipe): VersionData {
	const refs = all<{ id: string | null }>('SELECT ref_recipe_id AS id FROM recipe_ingredients WHERE recipe_id = ? ORDER BY position', r.id).map((x) => x.id);
	return {
		name: r.name, description: r.description, sourceUrl: r.sourceUrl,
		prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes, totalMinutes: r.totalMinutes,
		servings: r.servings, yieldText: r.yieldText, cookTemp: r.cookTemp, nutrition: r.nutrition,
		ingredients: r.ingredients.map(({ meta: _m, ...i }, n) => ({ ...i, ...(refs[n] ? { refId: refs[n] } : {}) })),
		steps: r.steps, notes: r.notes, tags: r.tags, categories: r.categories, tools: r.tools, extras: r.extras
	};
}

/** Keep a recipe as it is now, just before it's changed. A save that changed nothing leaves no second copy. */
export function keepVersion(r: Recipe, editedBy: string | null) {
	const data = JSON.stringify(contentOf(r));
	const last = get<{ id: number; data: string; image: string | null }>('SELECT id, data, image FROM recipe_versions WHERE recipe_id = ? ORDER BY id DESC LIMIT 1', r.id);
	if (last && last.data === data && last.image === r.image) run("UPDATE recipe_versions SET edited_by = ?, edited_at = datetime('now') WHERE id = ?", editedBy, last.id);
	else run('INSERT INTO recipe_versions (recipe_id, data, image, edited_by) VALUES (?,?,?,?)', r.id, data, r.image, editedBy);
}

type Row = { id: number; data: string; image: string | null; editedAt: string; editedBy: string | null };
const read = (v: Row): RecipeVersion => ({ ...v, data: JSON.parse(v.data) });

/** A recipe's earlier versions, latest first, without those that are what it is now. */
export function recipeVersions(r: Recipe): RecipeVersion[] {
	const now = JSON.stringify(contentOf(r));
	return all<Row>(
		`SELECT v.id, v.data, v.image, v.edited_at AS editedAt, u.name AS editedBy FROM recipe_versions v LEFT JOIN users u ON u.id = v.edited_by
		 WHERE v.recipe_id = ? ORDER BY v.id DESC LIMIT ?`, r.id, KEEP_VERSIONS
	).filter((v) => v.data !== now || v.image !== r.image).map(read);
}

const PARTS = {
	name: ['name'], description: ['description'], details: ['sourceUrl', 'prepMinutes', 'cookMinutes', 'totalMinutes', 'servings', 'yieldText', 'cookTemp'],
	ingredients: ['ingredients'], steps: ['steps'], notes: ['notes'], nutrition: ['nutrition'], tags: ['tags'], categories: ['categories'], tools: ['tools'], extras: ['extras']
} satisfies Record<string, (keyof VersionData)[]>;
export type VersionPart = keyof typeof PARTS | 'photo';

/** Which parts of a recipe are different now from what they were in a version. */
export function differences(r: Recipe, v: RecipeVersion): VersionPart[] {
	const now = contentOf(r);
	const changed = (Object.keys(PARTS) as (keyof typeof PARTS)[]).filter((p) => PARTS[p].some((k) => JSON.stringify(now[k]) !== JSON.stringify(v.data[k])));
	return v.image === r.image ? changed : [...changed, 'photo'];
}

export function recipeVersion(recipeId: string, id: number): RecipeVersion | null {
	const v = get<Row>('SELECT id, data, image, edited_at AS editedAt, NULL AS editedBy FROM recipe_versions WHERE recipe_id = ? AND id = ?', recipeId, id);
	return v ? read(v) : null;
}

export const hasVersions = (recipeId: string) => !!get('SELECT 1 FROM recipe_versions WHERE recipe_id = ? LIMIT 1', recipeId);

/** Drop the versions past the last KEEP_VERSIONS of each recipe, and photos only they had. Returns how many. */
export function pruneVersions(): number {
	const old = all<{ id: number; image: string | null }>(
		'SELECT id, image FROM (SELECT id, image, row_number() OVER (PARTITION BY recipe_id ORDER BY id DESC) AS n FROM recipe_versions) WHERE n > ?', KEEP_VERSIONS
	);
	if (!old.length) return 0;
	tx(() => old.forEach((v) => run('DELETE FROM recipe_versions WHERE id = ?', v.id)));
	for (const image of new Set(old.map((v) => v.image))) removeImage(image);
	return old.length;
}
