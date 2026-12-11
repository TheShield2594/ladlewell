import { all, get, run, tx, uid } from '../db';
import { saveRecipe, setRecipeImage, setUserRecipe } from '../recipes';
import { removeImage, storeImage } from '../images';
import { emit } from '../webhooks';
import { createList } from '../shopping';
import type { ImportBundle, ImportOptions, ImportedRecipe } from './types';
import { isZip, isGzip, json, text, unzip, type Files } from './zip';
import { isMealieBackup, looksLikeMealieRecipe, mealieBackup, mealieExport, mealieJson } from './mealie';
import { isNextcloud, nextcloud, schemaJson } from './schemaorg';
import { csv, isPaprika, isTandoor, paprika, tandoor } from './others';
import { chowdown, cookn, copyMeThat, isChowdown, isCookn, isCopyMeThat, isMyRecipeBox, isRecipeKeeper, myRecipeBox, recipeKeeper } from './more';

export { mealieApi } from './mealie';

export const SOURCE_LABELS: Record<string, string> = {
	'mealie-api': 'Mealie (live server)',
	'mealie-backup': 'Mealie backup',
	'mealie-export': 'Mealie recipe export',
	'mealie-json': 'Mealie JSON',
	paprika: 'Paprika',
	tandoor: 'Tandoor',
	nextcloud: 'Nextcloud Cookbook',
	'schema-json': 'schema.org JSON',
	csv: 'CSV / Plan to Eat',
	chowdown: 'Chowdown',
	copymethat: 'Copy Me That',
	recipekeeper: 'Recipe Keeper',
	myrecipebox: 'My Recipe Box',
	cookn: "Cook'n",
	ladlewell: 'Ladlewell export'
};

/** Work out what a dropped file is and open it. */
export function openFile(bytes: Uint8Array, filename: string, opts: { userEmail?: string | null } = {}): ImportBundle {
	const name = filename.toLowerCase();
	if (isZip(bytes)) {
		const files: Files = unzip(bytes);
		if (isMealieBackup(files)) return mealieBackup(files, { preferUserEmail: opts.userEmail });
		if (isPaprika(files)) return paprika(files);
		if (Object.keys(files).some((k) => /(^|\/)ladlewell\.json$/.test(k))) return ladlewellExport(files);
		if (isNextcloud(files)) return nextcloud(files);
		// Cook'n can also be a zip of zips, so it must be checked before Tandoor
		if (isCookn(files)) return cookn(files);
		if (isTandoor(files)) return tandoor(files);
		if (isChowdown(files)) return chowdown(files);
		if (isRecipeKeeper(files)) return recipeKeeper(files);
		if (isCopyMeThat(files)) return copyMeThat(files);
		const csvKey = Object.keys(files).find((k) => k.toLowerCase().endsWith('.csv') && isMyRecipeBox(text(files[k])));
		if (csvKey) return myRecipeBox(text(files[csvKey]));
		const exp = mealieExport(files);
		return exp;
	}
	if (isGzip(bytes) && name.endsWith('.paprikarecipe')) return paprika({ [filename]: bytes });
	const t = text(bytes).trim();
	if (/\.html?$/.test(name) || /^<(!doctype|html)/i.test(t)) {
		const files: Files = { [filename]: bytes };
		if (isRecipeKeeper(files)) return recipeKeeper(files);
		if (isCopyMeThat(files)) return copyMeThat(files);
		throw new Error("That HTML file isn't a Recipe Keeper or Copy Me That export.");
	}
	if (isMyRecipeBox(t)) return myRecipeBox(t);
	if (name.endsWith('.csv') || (!t.startsWith('{') && !t.startsWith('[') && t.includes(','))) return csv(t);
	let data: unknown;
	try {
		data = json(bytes);
	} catch {
		throw new Error("That file isn't a format Ladlewell recognises (zip, JSON or CSV).");
	}
	const first = Array.isArray(data) ? data[0] : data;
	if (looksLikeMealieRecipe(first)) return mealieJson(data);
	return schemaJson(data);
}

function ladlewellExport(files: Files): ImportBundle {
	const key = Object.keys(files).find((k) => /(^|\/)ladlewell\.json$/.test(k))!;
	const dir = key.slice(0, -'ladlewell.json'.length);
	const data = json(files[key]);
	return {
		source: 'ladlewell',
		recipes: (data.recipes ?? []).map((r: any) => ({
			externalId: r.id,
			slug: r.slug,
			// A food's own substitutes travel on its ingredients' display details.
			draft: { ...r, ingredients: (r.ingredients ?? []).map((i: any) => (i.meta?.foodSubstitutes ? { ...i, foodSubstitutes: i.meta.foodSubstitutes } : i)) },
			image: r.image ? files[`${dir}images/${r.image}`] ?? null : null,
			rating: r.rating,
			favorite: r.favorite
		}))
	};
}

/* ───────────────────────── running an import ───────────────────────── */

interface Progress {
	created: number;
	updated: number;
	skipped: number;
	failed: number;
	images: number;
	mealPlan: number;
	shoppingItems: number;
	pantry: number;
	total?: number;
}

function log(id: string, line: string) {
	const row = get<{ log: string }>('SELECT log FROM imports WHERE id = ?', id);
	const arr: string[] = row ? JSON.parse(row.log) : [];
	arr.push(line);
	run('UPDATE imports SET log = ? WHERE id = ?', JSON.stringify(arr.slice(-500)), id);
}

function save(id: string, p: Progress, status?: string) {
	if (status) run("UPDATE imports SET summary = ?, status = ?, finished_at = datetime('now') WHERE id = ?", JSON.stringify(p), status, id);
	else run('UPDATE imports SET summary = ? WHERE id = ?', JSON.stringify(p), id);
}

export function startImport(open: () => Promise<ImportBundle> | ImportBundle, sourceHint: string, userId: string, options: ImportOptions): string {
	const id = uid();
	run('INSERT INTO imports (id, source, created_by) VALUES (?, ?, ?)', id, sourceHint, userId);
	void (async () => {
		const p: Progress = { created: 0, updated: 0, skipped: 0, failed: 0, images: 0, mealPlan: 0, shoppingItems: 0, pantry: 0 };
		try {
			const bundle = await open();
			run('UPDATE imports SET source = ? WHERE id = ?', bundle.source, id);
			await applyBundle(id, bundle, userId, options, p);
			save(id, p, p.failed && !p.created && !p.updated ? 'failed' : 'done');
			emit('import.finished', { source: bundle.source, ...p });
		} catch (e) {
			log(id, `✕ ${(e as Error).message}`);
			save(id, p, 'failed');
		}
	})();
	return id;
}

async function resolveImage(img: ImportedRecipe['image']): Promise<Uint8Array | null> {
	if (!img) return null;
	if (typeof img === 'function') return img().catch(() => null);
	return img;
}

export async function applyBundle(importId: string, bundle: ImportBundle, userId: string, options: ImportOptions, p: Progress) {
	const idMap = new Map<string, string>(); // external id → our id
	const pendingRefs: [string, number, string][] = []; // sub-recipes that may be imported later in the same run
	for (const w of bundle.warnings ?? []) log(importId, `· ${w}`);

	let n = 0;
	for await (const item of bundle.recipes) {
		n++;
		if (item.error) {
			p.failed++;
			log(importId, `✕ ${item.error}`);
			continue;
		}
		try {
			const existing = get<{ id: string; image: string | null }>(
				'SELECT id, image FROM recipes WHERE import_source LIKE ? AND external_id = ?',
				bundle.source.split('-')[0] + '%', item.externalId
			);
			if (existing && options.duplicates === 'skip') {
				idMap.set(item.externalId, existing.id);
				p.skipped++;
				continue;
			}
			const { id } = saveRecipe(item.draft, {
				id: existing && options.duplicates === 'update' ? existing.id : undefined,
				userId,
				importSource: bundle.source,
				externalId: item.externalId,
				slug: item.slug
			});
			idMap.set(item.externalId, id);
			item.draft.ingredients.forEach((ing, pos) => {
				const key = ing.refSlug || ing.refName;
				if (key) pendingRefs.push([id, pos, key]);
			});
			existing && options.duplicates === 'update' ? p.updated++ : p.created++;

			const bytes = await resolveImage(item.image);
			if (bytes) {
				const name = storeImage(id, bytes);
				if (name) {
					setRecipeImage(id, name);
					if (existing?.image && existing.image !== name) removeImage(existing.image);
					p.images++;
				}
			}
			if (item.rating || item.favorite) setUserRecipe(userId, id, { rating: item.rating ?? null, favorite: !!item.favorite });
			if (item.journal?.length) {
				tx(() => {
					if (existing && options.duplicates === 'update') run('DELETE FROM journal WHERE recipe_id = ?', id);
					for (const j of item.journal!) {
						run('INSERT INTO journal (id, recipe_id, user_id, kind, subject, body, at) VALUES (?,?,?,?,?,?, coalesce(?, datetime(\'now\')))',
							uid(), id, userId, j.kind, j.subject, j.body, j.at ? new Date(j.at).toISOString().replace('T', ' ').slice(0, 19) : null);
					}
				});
			}
		} catch (e) {
			p.failed++;
			log(importId, `✕ ${item.draft?.name ?? item.externalId}: ${(e as Error).message}`);
		}
		if (n % 10 === 0) save(importId, p);
	}
	for (const [rid, pos, key] of pendingRefs) {
		run(
			`UPDATE recipe_ingredients SET ref_recipe_id = (SELECT id FROM recipes WHERE (slug = ? OR name = ? COLLATE NOCASE) AND id != ? LIMIT 1)
			 WHERE recipe_id = ? AND position = ? AND ref_recipe_id IS NULL`,
			key, key, rid, rid, pos
		);
	}
	save(importId, p);
	log(importId, `✓ ${p.created} new, ${p.updated} updated, ${p.skipped} already here, ${p.images} photos`);

	if (!bundle.extras || !(options.includeMealPlan || options.includeShopping || options.includePantry)) return;
	const before = bundle.warnings?.length ?? 0;
	const extras = await bundle.extras();
	for (const w of bundle.warnings?.slice(before) ?? []) log(importId, `· ${w}`);

	// Plans, lists and the pantry land in the household of whoever runs the import
	const hid = get<{ h: string }>('SELECT household_id AS h FROM users WHERE id = ?', userId)?.h ?? 'home';
	tx(() => {
		if (options.includeMealPlan)
			for (const m of extras.mealPlan ?? []) {
				const recipeId = m.recipeExternalId ? (idMap.get(m.recipeExternalId) ?? findByExternal(m.recipeExternalId)) : null;
				if (!recipeId && !m.title && !m.note) continue;
				const dupe = get('SELECT 1 FROM meal_plan WHERE household_id = ? AND date = ? AND meal = ? AND coalesce(recipe_id, \'\') = coalesce(?, \'\') AND title = ?', hid, m.date, m.meal, recipeId, m.title);
				if (dupe) continue;
				run('INSERT INTO meal_plan (id, date, meal, recipe_id, title, note, scale, created_by, household_id) VALUES (?,?,?,?,?,?,?,?,?)',
					uid(), m.date, m.meal, recipeId, m.title, m.note, m.scale ?? 1, userId, hid);
				p.mealPlan++;
			}
		if (options.includeShopping)
			for (const l of extras.shoppingLists ?? []) {
				const name = get('SELECT 1 FROM shopping_lists WHERE household_id = ? AND name = ?', hid, l.name) ? `${l.name} (imported)` : l.name;
				const listId = createList(hid, name);
				l.items.forEach((i, pos) => {
					if (!i.food && !i.note) return;
					run('INSERT INTO shopping_items (id, list_id, position, checked, quantity, unit, food, note, aisle) VALUES (?,?,?,?,?,?,?,?,?)',
						uid(), listId, pos, i.checked, i.quantity, i.unit, i.food, i.note, i.aisle);
					p.shoppingItems++;
				});
			}
		if (options.includePantry)
			for (const i of extras.pantry ?? []) {
				run('INSERT INTO pantry_items (id, food, quantity, unit, minimum_quantity, location, expires_on, note, household_id) VALUES (?,?,?,?,?,?,?,?,?)',
					uid(), i.food, i.quantity, i.unit, i.minimumQuantity, i.location, i.expiresOn ? String(i.expiresOn).slice(0, 10) : null, i.note, hid);
				p.pantry++;
			}
	});
	const bits = [
		options.includeMealPlan && `${p.mealPlan} meal-plan entries`,
		options.includeShopping && `${p.shoppingItems} shopping items`,
		options.includePantry && `${p.pantry} pantry items`
	].filter(Boolean);
	if (bits.length) log(importId, `✓ ${bits.join(', ')}`);
	save(importId, p);
}

function findByExternal(ext: string): string | null {
	return get<{ id: string }>('SELECT id FROM recipes WHERE external_id = ?', ext)?.id ?? null;
}

export function getImport(id: string) {
	const r = get<Record<string, any>>('SELECT * FROM imports WHERE id = ?', id);
	if (!r) return null;
	return { id: r.id, source: r.source, status: r.status as 'running' | 'done' | 'failed', summary: r.summary ? (JSON.parse(r.summary) as Progress) : null, log: JSON.parse(r.log) as string[], createdAt: r.created_at, finishedAt: r.finished_at };
}

/** The latest imports, newest first, without their logs. */
export function recentImports(limit = 10) {
	return all<{ id: string; source: string; status: 'running' | 'done' | 'failed'; summary: string | null; createdAt: string; finishedAt: string | null }>(
		'SELECT id, source, status, summary, created_at AS createdAt, finished_at AS finishedAt FROM imports ORDER BY created_at DESC LIMIT ?', limit
	).map((r) => ({ ...r, summary: r.summary ? (JSON.parse(r.summary) as Progress) : null }));
}
