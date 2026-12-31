import { setImmediate as nextTurn } from 'node:timers/promises';
import { all, get, run, tx, uid } from '../db';
import { attachImage, canEdit, getRecipe, householdOf, saveRecipe, setUserRecipe } from '../recipes';
import { recipeWhere } from '../recipe-filter';
import { removeImage, storeImage } from '../images';
import { addRecipeAsset, removeAsset, sameAsset } from '../assets';
import { cleanFilter, cookbooks, saveCookbook, type CookbookFilter } from '../cookbooks';
import { householdPreferences } from '../households';
import { isMeal } from '../mealplan';
import { isRealDay } from '$lib/format';
import { emit } from '../webhooks';
import { createList, labelOrder, setLabelOrder } from '../shopping';
import { refreshProfile } from '../diet';
import { foodKey, invalidate as invalidateFoods, unitKey } from '../foods';
import { likeness } from './identity';
import { isFailure, type ImportedCookbook, type ImportedShoppingList, type ImportBundle, type ImportOptions, type ImportedRecipe } from './types';
import { isZip, isGzip, json, text, unzip, type Files } from './zip';
import { isMealieBackup, looksLikeMealieRecipe, mealieBackup, mealieExport, mealieJson } from './mealie';
import { isNextcloud, nextcloud, schemaJson } from './schemaorg';
import { csv, isPaprika, isTandoor, paprika, tandoor } from './others';
import { chowdown, cookn, copyMeThat, isChowdown, isCookn, isCopyMeThat, isMyRecipeBox, isRecipeKeeper, myRecipeBox, recipeKeeper } from './more';
import { cooklang, cookmate, isCooklang, isCookmate, isMealMaster, isMela, looksLikeCookmate, mealMaster, mela } from './notes';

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
	mela: 'Mela',
	cookmate: 'Cookmate',
	cooklang: 'Cooklang',
	mealmaster: 'MealMaster',
	ladlewell: 'Ladlewell export'
};

/** An app's export, as Ladlewell recognises and reads it. */
interface Source {
	detect: (files: Files) => boolean;
	open: (files: Files, opts: { userEmail?: string | null }) => ImportBundle;
}

const LADLEWELL_JSON = /(^|\/)ladlewell\.json$/;
const myRecipeBoxCsv = (files: Files) => Object.keys(files).find((k) => k.toLowerCase().endsWith('.csv') && isMyRecipeBox(text(files[k])));

const recipeKeeperSource: Source = { detect: isRecipeKeeper, open: recipeKeeper };
const copyMeThatSource: Source = { detect: isCopyMeThat, open: copyMeThat };

/** Zip archives, in the order they're tried: the first that recognises the files opens them. */
const ZIP_SOURCES: Source[] = [
	{ detect: isMealieBackup, open: (files, o) => mealieBackup(files, { preferUserEmail: o.userEmail }) },
	{ detect: isPaprika, open: paprika },
	{ detect: (files) => Object.keys(files).some((k) => LADLEWELL_JSON.test(k)), open: ladlewellExport },
	{ detect: isNextcloud, open: nextcloud },
	// Cook'n can also be a zip of zips, so it must be checked before Tandoor
	{ detect: isCookn, open: cookn },
	{ detect: isTandoor, open: tandoor },
	{ detect: isChowdown, open: chowdown },
	{ detect: isMela, open: mela },
	{ detect: isCooklang, open: cooklang },
	{ detect: isCookmate, open: cookmate },
	recipeKeeperSource,
	copyMeThatSource,
	{ detect: (files) => !!myRecipeBoxCsv(files), open: (files) => myRecipeBox(text(files[myRecipeBoxCsv(files)!])) }
];

/** Single HTML files: the apps that export one page of recipes. */
const HTML_SOURCES: Source[] = [recipeKeeperSource, copyMeThatSource];

/** Work out what a dropped file is and open it. */
export function openFile(bytes: Uint8Array, filename: string, opts: { userEmail?: string | null } = {}): ImportBundle {
	const name = filename.toLowerCase();
	if (isZip(bytes)) {
		const files: Files = unzip(bytes);
		// A zip nothing else recognises is read as a Mealie recipe export, which says what it found.
		return (ZIP_SOURCES.find((s) => s.detect(files))?.open ?? mealieExport)(files, opts);
	}
	if (isGzip(bytes) && name.endsWith('.paprikarecipe')) return paprika({ [filename]: bytes });
	if (name.endsWith('.melarecipe')) return mela({ [filename]: bytes });
	if (name.endsWith('.cook')) return cooklang({ [filename]: bytes });
	const t = text(bytes).trim();
	if (isMealMaster(t)) return mealMaster(plainText(bytes));
	if (looksLikeCookmate(t)) return cookmate({ 'cookbook.xml': bytes });
	if (/\.html?$/.test(name) || /^<(!doctype|html)/i.test(t)) {
		const files: Files = { [filename]: bytes };
		const source = HTML_SOURCES.find((s) => s.detect(files));
		if (source) return source.open(files, opts);
		throw new Error("That HTML file isn't a Recipe Keeper or Copy Me That export.");
	}
	if (isMyRecipeBox(t)) return myRecipeBox(t);
	if (name.endsWith('.csv') || (!t.startsWith('{') && !t.startsWith('[') && t.includes(','))) return csv(t);
	let data: unknown;
	try {
		data = json(bytes);
	} catch {
		throw new Error("That file isn't a format Ladlewell recognises (zip, JSON, CSV or one of the apps listed on the Import page).");
	}
	const first = Array.isArray(data) ? data[0] : data;
	if (looksLikeMealieRecipe(first)) return mealieJson(data);
	return schemaJson(data);
}

/** Text from before UTF-8 was everywhere, as old MealMaster collections are. */
function plainText(bytes: Uint8Array): string {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const words = (v: unknown) => (typeof v === 'string' ? v : '');

/** Ladlewell's own export (see ../export.ts). Those of earlier versions lack the parts added since. */
function ladlewellExport(files: Files): ImportBundle {
	const key = Object.keys(files).find((k) => LADLEWELL_JSON.test(k))!;
	const dir = key.slice(0, -'ladlewell.json'.length);
	const data = json(files[key]);
	const photo = (name: unknown) => (name ? files[`${dir}images/${name}`] ?? null : null);
	return {
		source: 'ladlewell',
		recipes: list(data.recipes).map((r: any) => ({
			externalId: r.id,
			slug: r.slug,
			// A food's own substitutes travel on its ingredients' display details.
			draft: { ...r, ingredients: (r.ingredients ?? []).map((i: any) => (i.meta?.foodSubstitutes ? { ...i, foodSubstitutes: i.meta.foodSubstitutes } : i)) },
			image: photo(r.image),
			rating: r.rating,
			favorite: r.favorite,
			journal: list(r.journal).map((j) => ({
				id: words(j.id), kind: j.kind, body: words(j.body), at: j.at ? `${words(j.at).replace(' ', 'T')}Z` : null, image: photo(j.image), byOther: !j.mine,
				// Shown in place of an account's name when there's no author.
				subject: !j.mine && j.kind === 'comment' && j.who ? words(j.who) : words(j.subject)
			})),
			attachments: list(r.attachments).flatMap((a) => {
				const bytes = files[`${dir}assets/${a.file}`];
				return bytes ? [{ name: words(a.name) || 'Attachment', mime: words(a.mime), bytes }] : [];
			})
		})),
		extras: async () => ({
			mealPlan: list(data.mealPlan).filter((m) => isRealDay(m.date) && isMeal(m.meal)).map((m) => ({
				date: m.date, meal: m.meal, recipeExternalId: m.recipeId ?? null, title: words(m.title), note: words(m.note), scale: m.scale > 0 ? m.scale : 1, series: m.series ?? null
			})),
			pantry: list(data.pantry).filter((i) => words(i.food)),
			shoppingLists: list(data.shoppingLists).filter((l) => words(l.name)).map((l) => ({ name: l.name, labelOrder: list(l.labelOrder), items: list(l.items) })),
			cookbooks: list(data.cookbooks).filter((c) => words(c.name)).map((c) => ({ name: c.name, description: words(c.description), filter: cleanFilter(c.filter), shared: !!c.shared }))
		})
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

/**
 * Imports run inside the server, so any still marked as running when it starts were cut short. Called once at
 * start-up; what they had saved stays, and importing again skips it.
 */
export function failInterruptedImports() {
	for (const { id } of all<{ id: string }>("SELECT id FROM imports WHERE status = 'running'")) {
		log(id, '✕ The server restarted before this import finished. Start it again: recipes that are already here can be skipped.');
		run("UPDATE imports SET status = 'failed', finished_at = datetime('now') WHERE id = ?", id);
	}
}

/** Whether someone has as many imports running as they may; another waits until one is done. */
export const importsFull = (userId: string) => (get<{ n: number }>("SELECT count(*) AS n FROM imports WHERE status = 'running' AND created_by = ?", userId)?.n ?? 0) >= 2;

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
			emit('import.finished', { source: bundle.source, ...p }, householdOf(userId) ?? undefined);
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

/** A date from another app as SQLite's "YYYY-MM-DD HH:MM:SS", or null when it isn't one. */
function sqlTime(at: string | null): string | null {
	const d = at ? new Date(at) : null;
	return d && !isNaN(d.getTime()) ? d.toISOString().replace('T', ' ').slice(0, 19) : null;
}

/** A rating as people here give them: half stars from 0.5 to 5. */
function starsOf(v: unknown): number | undefined {
	const n = Number(v);
	return n > 0 ? Math.min(5, Math.max(0.5, Math.round(n * 2) / 2)) : undefined;
}

export interface PersistContext {
	/** The bundle's source, such as "mealie-backup": a recipe counts as already here if it came from the same app */
	source: string;
	userId: string;
	duplicates: ImportOptions['duplicates'];
	/** The recipes this run has saved or found so far, and the id of the item each was for. None is taken for another item that once shared its id. */
	seen?: Map<string, string>;
	/** Items that only the name ties to a recipe here, as it does others: none of them is taken for it. */
	unsure?: Set<string>;
}

export interface Persisted {
	id: string;
	outcome: 'created' | 'updated' | 'skipped';
	/** Whether a photo was stored */
	image: boolean;
	/** Skipped because the importer may not edit the recipe that's already here */
	locked?: boolean;
}

/** Whether this person may change a recipe, as when they edit it by hand. */
function mayUpdate(recipeId: string, userId: string): boolean {
	const r = getRecipe(recipeId);
	const u = get<{ is_admin: number; household_id: string }>('SELECT is_admin, household_id FROM users WHERE id = ?', userId);
	return !!r && !!u && canEdit(r, { id: userId, isAdmin: !!u.is_admin, householdId: u.household_id });
}

/** An id as another app may write it: Mealie's backups leave out the dashes its API has. The id as given comes first. */
function idForms(id: string): string[] {
	const hex = /^[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}$/i.test(id) ? id.replace(/-/g, '').toLowerCase() : null;
	return hex ? [...new Set([id, hex, hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')])] : [id];
}

/**
 * The recipe an item is already here as, if any; `sure` is false when only its name and page say so. `own` is set for
 * a recipe that comes back from Ladlewell's own export, which knows it by its id here.
 */
function findKnown(item: ImportedRecipe, ctx: PersistContext): { id: string; sure: boolean; own?: boolean } | undefined {
	// Only a recipe the importer's household may see counts as already here: another library's copy is left alone.
	const v = recipeWhere({ visibleTo: householdOf(ctx.userId) });
	const from = ctx.source.split('-')[0] + '%';
	if (ctx.source === 'ladlewell') {
		const own = get<{ id: string }>(`SELECT r.id FROM recipes r WHERE r.id = ? AND ${v.sql}`, item.externalId, ...v.params);
		if (own) return { id: own.id, sure: true, own: true };
	}
	const exact = byExternalId(item.externalId, { sql: `r.import_source LIKE ? AND ${v.sql}`, params: [from, ...v.params] });
	if (exact) return { id: exact, sure: true };
	if (!item.formerIds?.length) return undefined;
	// An older id may have been shared, so the name has to fit too (the id may be the name, before it was changed here).
	const older = all<{ id: string }>(
		`SELECT r.id FROM recipes r WHERE r.import_source LIKE ? AND r.external_id IN (${item.formerIds.map(() => '?').join(',')}) AND (r.name = ? COLLATE NOCASE OR r.external_id = ?) AND ${v.sql} ORDER BY r.created_at, r.rowid`,
		from, ...item.formerIds, item.draft.name, item.draft.name, ...v.params
	).filter((r) => (ctx.seen?.get(r.id) ?? item.externalId) === item.externalId).map((r) => ({ id: r.id, like: likeness(item.draft, getRecipe(r.id)!) }));
	const best = older.find((r) => r.like === 'same') ?? (ctx.unsure?.has(item.externalId) ? undefined : older.find((r) => r.like === 'maybe'));
	return best && { id: best.id, sure: best.like === 'same' };
}

/**
 * Save one imported recipe with its photo, the importer's rating and favorite, and its journal, all or nothing.
 * The photo is fetched first, so a slow or failing download leaves nothing half written.
 */
export async function persistImportedRecipe(item: ImportedRecipe, ctx: PersistContext): Promise<Persisted> {
	const find = () => findKnown(item, ctx);
	const known = find();
	if (known && ctx.duplicates === 'skip') return { id: known.id, outcome: 'skipped', image: false };
	if (known && ctx.duplicates === 'update' && !mayUpdate(known.id, ctx.userId)) return { id: known.id, outcome: 'skipped', image: false, locked: true };
	const bytes = await resolveImage(item.image);
	const photo: { name: string | null } = { name: null };
	/** Files written along the way, to take back if the rest fails. */
	const files: { images: (string | null)[]; assets: string[] } = { images: [], assets: [] };
	let saved: Persisted;
	try {
		// Looked up again inside the transaction: another import may have saved this recipe during the download.
		saved = tx(() => {
			const existing = find();
			if (existing && ctx.duplicates === 'skip') return { id: existing.id, outcome: 'skipped' as const, image: false };
			const updating = !!existing && ctx.duplicates === 'update';
			if (updating && !mayUpdate(existing.id, ctx.userId)) return { id: existing.id, outcome: 'skipped' as const, image: false, locked: true };
			// Most apps have no cooking temperature: one added here stays unless the import brings its own.
			const draft = updating && item.draft.cookTemp === undefined ? { ...item.draft, cookTemp: getRecipe(existing.id)?.cookTemp } : item.draft;
			const { id } = saveRecipe(draft, { id: updating ? existing.id : undefined, userId: ctx.userId, importSource: ctx.source, externalId: item.externalId, slug: item.slug });
			// Its own export doesn't change which app a recipe came from, or its id there.
			if (updating && !existing.own) run('UPDATE recipes SET external_id = ? WHERE id = ?', item.externalId, id);
			const rating = starsOf(item.rating);
			if (rating || item.favorite) setUserRecipe(ctx.userId, id, { rating, favorite: item.favorite || undefined });
			if (item.journal?.length) {
				// Only what this person's earlier import brought is replaced; what people wrote here stays.
				// Ladlewell's own entries have ids to know them by, so none need replacing.
				if (updating && ctx.source !== 'ladlewell') run('DELETE FROM journal WHERE recipe_id = ? AND user_id = ? AND imported = 1', id, ctx.userId);
				for (const j of item.journal) {
					const taken = j.id ? get<{ recipe_id: string }>('SELECT recipe_id FROM journal WHERE id = ?', j.id) : undefined;
					if (updating && taken?.recipe_id === id) continue;
					const at = sqlTime(j.at);
					// Entries imported before they were marked as such are recognised by what they say.
					const author = j.byOther ? null : ctx.userId;
					if (updating && get('SELECT 1 FROM journal WHERE recipe_id = ? AND user_id IS ? AND kind = ? AND subject = ? AND body = ? AND at = coalesce(?, at)', id, author, j.kind, j.subject, j.body, at)) continue;
					const image = j.image ? storeImage(id, j.image) : null;
					files.images.push(image);
					run("INSERT INTO journal (id, recipe_id, user_id, kind, subject, body, image, at, imported, imported_by) VALUES (?,?,?,?,?,?,?, coalesce(?, datetime('now')), 1, ?)",
						j.id && !taken ? j.id : uid(), id, author, j.kind, j.subject, j.body, image, at, ctx.userId);
				}
			}
			const attached = all<{ name: string; size: number; file: string }>('SELECT name, size, file FROM recipe_assets WHERE recipe_id = ?', id);
			for (const a of item.attachments ?? []) {
				if (attached.some((b) => b.name === a.name.slice(0, 200) && b.size === a.bytes.length && sameAsset(b.file, a.bytes))) continue;
				const asset = addRecipeAsset(id, a.bytes, a.name, a.mime);
				if (asset) files.assets.push(get<{ file: string }>('SELECT file FROM recipe_assets WHERE id = ?', asset)!.file);
			}
			// Attached last, so the photo the recipe had before is taken only once the rest of the
			// save has succeeded: a rollback (a rejected journal entry, say) can't leave the recipe
			// pointing at a deleted file, and its replaced journal rows are already gone.
			if (bytes) photo.name = attachImage(id, bytes);
			return { id, outcome: updating ? ('updated' as const) : ('created' as const), image: !!photo.name };
		});
	} catch (e) {
		for (const name of [photo.name, ...files.images]) removeImage(name);
		files.assets.forEach(removeAsset);
		// Saving a recipe can teach the food cache substitutes the rollback just undid.
		invalidateFoods();
		throw e;
	}
	return saved;
}

export async function applyBundle(importId: string, bundle: ImportBundle, userId: string, options: ImportOptions, p: Progress) {
	const idMap = new Map<string, string>(); // external id → our id
	const pendingRefs: { rid: string; pos: number; key: string; food: string | null; text: string | null }[] = []; // sub-recipes that may be imported later in the same run
	for (const w of bundle.warnings ?? []) log(importId, `· ${w}`);
	const ctx: PersistContext = { source: bundle.source, userId, duplicates: options.duplicates, seen: new Map(), unsure: new Set() };

	const persist = async (item: ImportedRecipe) => {
		try {
			const saved = await persistImportedRecipe(item, ctx);
			for (const form of idForms(item.externalId)) idMap.set(form, saved.id);
			ctx.seen!.set(saved.id, item.externalId);
			p[saved.outcome]++;
			if (saved.image) p.images++;
			if (saved.locked) log(importId, `· ${item.draft.name}: locked, so it was left as it is`);
			if (saved.outcome !== 'skipped')
				item.draft.ingredients.forEach((ing, pos) => {
					const key = ing.refSlug || ing.refName;
					if (!key) return;
					const line = get<{ food: string | null; text: string | null }>('SELECT food, original_text AS text FROM recipe_ingredients WHERE recipe_id = ? AND position = ?', saved.id, pos);
					if (line) pendingRefs.push({ rid: saved.id, pos, key, ...line });
				});
		} catch (e) {
			p.failed++;
			log(importId, `✕ ${item.draft?.name ?? item.externalId}: ${(e as Error).message}`);
		}
	};

	// Recipes that may be an edited version of one here wait until those that surely are have been matched.
	const later: { item: ImportedRecipe; id: string }[] = [];
	let n = 0;
	for await (const item of bundle.recipes) {
		n++;
		// Saving is synchronous, so each recipe lets the requests that arrived meanwhile go first.
		await nextTurn();
		if (isFailure(item)) {
			p.failed++;
			log(importId, `✕ ${item.failed}`);
			continue;
		}
		const known = findKnown(item, ctx);
		if (known && !known.sure) later.push({ item, id: known.id });
		else await persist(item);
		if (n % 10 === 0) save(importId, p);
	}
	const wanted = new Map<string, Set<string>>();
	for (const { item, id } of later) wanted.set(id, (wanted.get(id) ?? new Set()).add(item.externalId));
	for (const { item, id } of later) if (wanted.get(id)!.size > 1) ctx.unsure!.add(item.externalId);
	for (const { item } of later) {
		await nextTurn();
		await persist(item);
	}
	const visible = recipeWhere({ visibleTo: householdOf(userId) });
	for (const [rid, refs] of Map.groupBy(pendingRefs, (r) => r.rid)) {
		await nextTurn();
		// A long import leaves time for someone to lock a recipe or change its ingredients: those stay as they are.
		if (!mayUpdate(rid, userId)) continue;
		tx(() => {
			let linked = false;
			for (const { pos, key, food, text } of refs) {
				const { changes } = run(
					`UPDATE recipe_ingredients SET ref_recipe_id = (SELECT r.id FROM recipes r WHERE (r.slug = ? OR r.name = ? COLLATE NOCASE) AND r.id != ? AND ${visible.sql} LIMIT 1)
					 WHERE recipe_id = ? AND position = ? AND food IS ? AND original_text IS ? AND ref_recipe_id IS NULL`,
					key, key, rid, ...visible.params, rid, pos, food, text
				);
				if (changes) linked = true;
			}
			// Its diet and nutrition were worked out before the recipes it uses were there. They change together with
			// the links, so the filters never go by the old ones.
			if (linked) refreshProfile(rid);
		});
	}
	save(importId, p);
	log(importId, `✓ ${p.created} new, ${p.updated} updated, ${p.skipped} already here, ${p.images} photos`);

	if (!bundle.extras || !(options.includeMealPlan || options.includeShopping || options.includePantry || bundle.source === 'ladlewell')) return;
	const before = bundle.warnings?.length ?? 0;
	const extras = await bundle.extras();
	for (const w of bundle.warnings?.slice(before) ?? []) log(importId, `· ${w}`);

	// Plans, lists and the pantry land in the household of whoever runs the import
	const hid = get<{ h: string }>('SELECT household_id AS h FROM users WHERE id = ?', userId)?.h ?? 'home';
	let books = 0;
	let here = 0; // plan entries, list items and pantry items that were already here
	tx(() => {
		if (options.includeMealPlan)
		{
			const meals = (extras.mealPlan ?? []).map((m) => ({
				...m, scale: m.scale ?? 1, recipeId: m.recipeExternalId ? (idMap.get(m.recipeExternalId) ?? byExternalId(m.recipeExternalId, recipeWhere({ visibleTo: hid }))) : null
			})).filter((m) => m.recipeId || m.title || m.note);
			type Planned = { date: string; meal: string; recipeId: string | null; title: string; note: string; scale: number };
			const slot = (m: Planned) => JSON.stringify([m.date, m.meal, m.recipeId, m.title]);
			const planned = all<Planned & { series: string | null }>('SELECT date, meal, recipe_id AS recipeId, title, note, scale, series_id AS series FROM meal_plan WHERE household_id = ?', hid);
			// One whose note or servings were changed here since is still the same meal.
			const known = pair(planned, meals, (m) => slot(m) + JSON.stringify([m.note, m.scale]), slot);
			// A repeating meal's series there → here. A meal put back joins those of its series that are still here.
			const series = new Map<string, string>();
			meals.forEach((m, i) => {
				const at = known[i]?.series;
				if (m.series && at && !series.has(m.series)) series.set(m.series, at);
			});
			for (const [i, m] of meals.entries()) {
				if (known[i]) {
					here++;
					continue;
				}
				if (m.series && !series.has(m.series)) series.set(m.series, uid());
				run('INSERT INTO meal_plan (id, date, meal, recipe_id, title, note, scale, created_by, household_id, series_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
					uid(), m.date, m.meal, m.recipeId, m.title, m.note, m.scale, userId, hid, m.series ? series.get(m.series) : null);
				p.mealPlan++;
			}
		}
		if (options.includeShopping) {
			const { added, skipped } = importLists(hid, extras.shoppingLists ?? [], bundle.source === 'ladlewell');
			p.shoppingItems += added;
			here += skipped;
		}
		if (options.includePantry) {
			const has = already(all<{ food: string; unit: string | null }>('SELECT food, unit FROM pantry_items WHERE household_id = ?', hid).map(pantryKey));
			for (const i of extras.pantry ?? []) {
				// What's here stays as it is: its amount has most likely been kept up here since.
				if (has(pantryKey(i))) {
					here++;
					continue;
				}
				run('INSERT INTO pantry_items (id, food, quantity, unit, minimum_quantity, location, expires_on, note, household_id) VALUES (?,?,?,?,?,?,?,?,?)',
					uid(), i.food, i.quantity, i.unit, i.minimumQuantity, i.location, i.expiresOn ? String(i.expiresOn).slice(0, 10) : null, i.note, hid);
				p.pantry++;
			}
		}
		books = importCookbooks(hid, extras.cookbooks ?? []);
	});
	const bits = [
		options.includeMealPlan && `${p.mealPlan} meal-plan entries`,
		options.includeShopping && `${p.shoppingItems} shopping items`,
		options.includePantry && `${p.pantry} pantry items`,
		books && `${books} cookbooks`
	].filter(Boolean);
	if (bits.length) log(importId, `✓ ${bits.join(', ')}${here ? ` (${here} already here)` : ''}`);
	save(importId, p);
}

/** The recipe with an id from another app, however that writes it; the very same spelling wins. */
function byExternalId(ext: string, where: { sql: string; params: unknown[] }): string | null {
	const forms = idForms(ext);
	return get<{ id: string }>(
		`SELECT r.id FROM recipes r WHERE r.external_id IN (${forms.map(() => '?').join(',')}) AND ${where.sql} ORDER BY r.external_id = ? DESC, r.created_at, r.rowid`, ...forms, ...where.params, ext
	)?.id ?? null;
}

/** Counts what's already here by a key, so each imported row can be matched to one of them. True while there are any left. */
function already(keys: string[]) {
	const left = new Map<string, number>();
	for (const k of keys) left.set(k, (left.get(k) ?? 0) + 1);
	return (key: string) => {
		const n = left.get(key) ?? 0;
		if (n) left.set(key, n - 1);
		return n > 0;
	};
}

/**
 * What's already here for each imported item, if anything. Each row here counts for one item, so two alike there become
 * two here. Rows are matched by the first key, then what's left by the next, looser one.
 */
function pair<K, H extends K, T extends K>(here: H[], items: T[], ...keys: ((x: K) => string)[]): (H | undefined)[] {
	const found: (H | undefined)[] = items.map(() => undefined);
	const left = new Set(here);
	for (const key of keys) {
		const byKey = Map.groupBy(left, key);
		items.forEach((item, i) => {
			const row = found[i] ? undefined : byKey.get(key(item))?.shift();
			if (row) left.delete((found[i] = row));
		});
	}
	return found;
}

const pantryKey = (i: { food: string; unit: string | null }) => JSON.stringify([foodKey(i.food), unitKey(i.unit)]);
const listKey = (i: { food: string | null; unit: string | null; note: string | null }) => JSON.stringify([i.food ? foodKey(i.food) : '', unitKey(i.unit), (i.note ?? '').trim().toLowerCase()]);

/** As many lists or cookbooks as one import brings. */
const MAX_BOOKS = 500;

/**
 * Add lists to a household's. One of the same name gets the items it doesn't have, so an import can be run again.
 * Several of one name become one, or with `apart` go to as many here, in order. Returns how many items were added.
 */
function importLists(householdId: string, found: ImportedShoppingList[], apart: boolean): { added: number; skipped: number } {
	const lists = found.slice(0, MAX_BOOKS);
	const kept = Map.groupBy(all<{ id: string; name: string }>('SELECT id, name FROM shopping_lists WHERE household_id = ? ORDER BY created_at, rowid', householdId), (l) => l.name);
	const ids = (name: string) => (kept.get(name) ?? []).map((l) => l.id);
	const named = Map.groupBy(lists, (l) => l.name);
	const here = new Map<ImportedShoppingList, { id: string; has: (key: string) => boolean }>();
	let [added, skipped] = [0, 0];
	for (const l of lists) {
		const alike = named.get(l.name)!;
		const as = apart ? l : alike[0];
		let list = here.get(as);
		if (!list) {
			// Earlier versions put a second import in a list of its own, called "… (imported)". Lists kept apart go by their
			// own name only, so they're found in the same order next time.
			const several = apart && alike.length > 1;
			const found = [...ids(l.name), ...(several ? [] : ids(`${l.name} (imported)`))];
			const n = alike.indexOf(as);
			const same = several ? found.slice(n, n + 1) : found;
			const items = same.flatMap((id) => all<{ food: string | null; unit: string | null; note: string | null }>('SELECT food, unit, note FROM shopping_items WHERE list_id = ?', id));
			list = { id: same[0] ?? createList(householdId, l.name), has: already(items.map(listKey)) };
			if (l.labelOrder?.length && !labelOrder(list.id).length) setLabelOrder(list.id, l.labelOrder);
			here.set(as, list);
		}
		let pos = get<{ p: number }>('SELECT coalesce(max(position), -1) + 1 AS p FROM shopping_items WHERE list_id = ?', list.id)!.p;
		for (const i of l.items) {
			if (!i.food && !i.note) continue;
			if (list.has(listKey(i))) {
				skipped++;
				continue;
			}
			run('INSERT INTO shopping_items (id, list_id, position, checked, quantity, unit, food, note, aisle) VALUES (?,?,?,?,?,?,?,?,?)',
				uid(), list.id, pos++, i.checked, i.quantity, i.unit, i.food, i.note, i.aisle);
			added++;
		}
	}
	return { added, skipped };
}

/**
 * Add cookbooks the household doesn't have yet, going by name (and filter, where several share one); returns how many. A shared one is shared here too, unless
 * the household keeps its own library. None is put on the public pages: that's for someone here to decide.
 */
function importCookbooks(householdId: string, found: ImportedCookbook[]): number {
	const books = found.slice(0, MAX_BOOKS);
	type Named = { name: string; filter: CookbookFilter };
	const name = (c: Named) => c.name.trim().toLowerCase();
	const known = pair(cookbooks({ isAdmin: false, householdId }), books, (c: Named) => JSON.stringify([name(c), cleanFilter(c.filter)]), name);
	const own = householdPreferences(householdId).separateLibrary;
	let n = 0;
	for (const [i, c] of books.entries()) {
		if (known[i]) continue;
		saveCookbook({ name: c.name, description: c.description, filter: c.filter, householdId: c.shared && !own ? null : householdId }, householdId);
		n++;
	}
	return n;
}

type ImportRow = { id: string; source: string; status: string; summary: string | null; log: string; created_by: string | null; created_at: string; finished_at: string | null };

/** An import's progress and log, for whoever started it or an admin; null for anyone else. */
export function getImport(id: string, viewer: { id: string; isAdmin: boolean }) {
	const r = get<ImportRow>('SELECT * FROM imports WHERE id = ?', id);
	if (!r || (!viewer.isAdmin && r.created_by !== viewer.id)) return null;
	return { id: r.id, source: r.source, status: r.status as 'running' | 'done' | 'failed', summary: r.summary ? (JSON.parse(r.summary) as Progress) : null, log: JSON.parse(r.log) as string[], createdAt: r.created_at, finishedAt: r.finished_at };
}

/** The latest imports, newest first, without their logs: someone's own, or everyone's. */
export function recentImports(limit = 10, userId?: string) {
	return all<{ id: string; source: string; status: 'running' | 'done' | 'failed'; summary: string | null; createdAt: string; finishedAt: string | null }>(
		'SELECT id, source, status, summary, created_at AS createdAt, finished_at AS finishedAt FROM imports WHERE ? IS NULL OR created_by = ? ORDER BY created_at DESC LIMIT ?', userId ?? null, userId ?? null, limit
	).map((r) => ({ ...r, summary: r.summary ? (JSON.parse(r.summary) as Progress) : null }));
}
