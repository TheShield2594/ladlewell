/** Recipe attachments (PDFs, scans, videos…). Files are stored under an opaque id, never the person's file name. */
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { all, get, IMAGE_DIR, run, uid } from './db';

export const ASSET_DIR = join(IMAGE_DIR, '..', 'assets');
export const MAX_ASSET = 50 * 1024 * 1024;

export interface RecipeAsset { id: string; name: string; mime: string; size: number }

/** Write bytes to a new file; its name, or null when it's too big. */
export function storeAsset(bytes: Uint8Array): string | null {
	if (bytes.length > MAX_ASSET) return null;
	mkdirSync(ASSET_DIR, { recursive: true });
	const file = crypto.randomUUID();
	writeFileSync(join(ASSET_DIR, file), bytes);
	return file;
}

export function removeAsset(file: string) {
	if (!/^[0-9a-f-]{36}$/.test(file)) return;
	const p = join(ASSET_DIR, file);
	if (existsSync(p)) unlinkSync(p);
}

/** Whether a stored file holds these bytes. */
export function sameAsset(file: string, bytes: Uint8Array): boolean {
	const p = join(ASSET_DIR, file);
	return existsSync(p) && readFileSync(p).equals(bytes);
}

export const recipeAssets = (recipeId: string) =>
	all<RecipeAsset>('SELECT id, name, mime, size FROM recipe_assets WHERE recipe_id = ? ORDER BY created_at', recipeId);

/** Attach a file to a recipe. Null when it's too big. */
export function addRecipeAsset(recipeId: string, bytes: Uint8Array, name: string, mime: string): string | null {
	const file = storeAsset(bytes);
	if (!file) return null;
	const id = uid();
	run('INSERT INTO recipe_assets (id, recipe_id, name, file, mime, size) VALUES (?,?,?,?,?,?)', id, recipeId, name.slice(0, 200), file, mime || 'application/octet-stream', bytes.length);
	return id;
}

/** Take an attachment off a recipe, file and all. False when the recipe has no such attachment. */
export function removeRecipeAsset(recipeId: string, id: string): boolean {
	const a = get<{ file: string }>('SELECT file FROM recipe_assets WHERE id = ? AND recipe_id = ?', id, recipeId);
	if (!a) return false;
	run('DELETE FROM recipe_assets WHERE id = ?', id);
	removeAsset(a.file);
	return true;
}

/** An attachment of the recipe a slug or id names, with the path of its file; null when either is missing. */
export function recipeAssetFile(slugOrId: string, id: string): { name: string; mime: string; path: string } | null {
	const a = get<{ name: string; file: string; mime: string }>(
		'SELECT a.name, a.file, a.mime FROM recipe_assets a JOIN recipes r ON r.id = a.recipe_id WHERE a.id = ? AND (r.slug = ? OR r.id = ?) ORDER BY r.id = ? DESC', id, slugOrId, slugOrId, slugOrId
	);
	const path = a && join(ASSET_DIR, a.file);
	return a && path && existsSync(path) ? { name: a.name, mime: a.mime, path } : null;
}
