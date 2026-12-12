import { zipSync, strToU8 } from 'fflate';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { all } from './db';
import { recipeWhere } from './recipe-filter';
import { getRecipe } from './recipes';
import { IMAGE_DIR } from './db';

export function exportAll(userId: string | null, ids?: string[], householdId = 'home'): Uint8Array {
	// Only recipes the household may see, whether named or all of them.
	const v = recipeWhere({ ids, visibleTo: householdId });
	const recipes = all<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${v.sql} ORDER BY r.created_at`, ...v.params)
		.map((r) => getRecipe(r.id, userId))
		.filter((r): r is NonNullable<typeof r> => !!r);
	const files: Record<string, Uint8Array> = {};
	for (const r of recipes) {
		if (r.image && existsSync(join(IMAGE_DIR, r.image))) files[`images/${r.image}`] = readFileSync(join(IMAGE_DIR, r.image));
	}
	const data = {
		app: 'ladlewell',
		version: 1,
		exportedAt: new Date().toISOString(),
		recipes,
		mealPlan: ids ? [] : all('SELECT date, meal, recipe_id AS recipeId, title, note, scale FROM meal_plan WHERE household_id = ? ORDER BY date', householdId),
		pantry: ids ? [] : all('SELECT food, quantity, unit, minimum_quantity AS minimumQuantity, location, expires_on AS expiresOn, note FROM pantry_items WHERE household_id = ?', householdId)
	};
	files['ladlewell.json'] = strToU8(JSON.stringify(data, null, 1));
	return zipSync(files, { level: 0 });
}
