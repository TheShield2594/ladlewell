import { createReadStream, readdirSync } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { DATA_DIR, IMAGE_DIR, all } from './db';
import { recipeWhere } from './recipe-filter';
import { getRecipe } from './recipes';
import { staleFiles, writeZip, type ZipSource } from './zip-stream';

/**
 * Recipes with their photos as a zip Ladlewell can import again, and with every recipe also the household's plan
 * and pantry. It's written to a temporary file a recipe at a time, so other requests are answered in between and
 * no library is too large; the file goes once it has been sent.
 */
export async function exportAll(userId: string | null, ids?: string[], householdId = 'home'): Promise<{ stream: ReadableStream<Uint8Array>; size: number }> {
	const left = readdirSync(DATA_DIR).filter((f) => /^\.export-.*\.zip$/.test(f)).map((f) => join(DATA_DIR, f));
	await Promise.all((await staleFiles(left)).map((f) => rm(f, { force: true })));
	const path = join(DATA_DIR, `.export-${crypto.randomUUID()}.zip`);
	try {
		await writeZip(path, contents(userId, ids, householdId));
		const { size } = await stat(path);
		const file = createReadStream(path);
		file.once('close', () => void rm(path, { force: true }).catch(() => {}));
		return { stream: Readable.toWeb(file) as ReadableStream<Uint8Array>, size };
	} catch (e) {
		await rm(path, { force: true });
		throw e;
	}
}

async function* contents(userId: string | null, ids: string[] | undefined, householdId: string): AsyncGenerator<ZipSource> {
	const photos = new Set<string>();
	yield { name: 'ladlewell.json', data: json(userId, ids, householdId, photos) };
	for (const p of photos) yield { name: `images/${p}`, path: join(IMAGE_DIR, p) };
}

/** The recipes and the rest as JSON, noting each recipe's photo in `photos`. */
async function* json(userId: string | null, ids: string[] | undefined, householdId: string, photos: Set<string>): AsyncGenerator<Uint8Array> {
	const bytes = (s: string) => new TextEncoder().encode(s);
	// Only recipes the household may see, whether named or all of them.
	const v = recipeWhere({ ids, visibleTo: householdId });
	const list = all<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${v.sql} ORDER BY r.created_at`, ...v.params);
	const mealPlan = ids ? [] : all('SELECT date, meal, recipe_id AS recipeId, title, note, scale FROM meal_plan WHERE household_id = ? ORDER BY date', householdId);
	const pantry = ids ? [] : all('SELECT food, quantity, unit, minimum_quantity AS minimumQuantity, location, expires_on AS expiresOn, note FROM pantry_items WHERE household_id = ?', householdId);
	yield bytes(`{"app":"ladlewell","version":1,"exportedAt":${JSON.stringify(new Date().toISOString())},\n"recipes":[`);
	let first = true;
	for (const { id } of list) {
		await nextTurn();
		const r = getRecipe(id, userId);
		if (!r) continue;
		if (r.image) photos.add(r.image);
		yield bytes((first ? '\n' : ',\n') + JSON.stringify(r));
		first = false;
	}
	yield bytes(`\n],\n"mealPlan":${JSON.stringify(mealPlan)},\n"pantry":${JSON.stringify(pantry)}}\n`);
}
