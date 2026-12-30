import { createReadStream, readdirSync } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { DATA_DIR, IMAGE_DIR, all, get } from './db';
import { ASSET_DIR } from './assets';
import { cookbooks } from './cookbooks';
import { recipeWhere, VISIBLE_TO } from './recipe-filter';
import { getRecipe } from './recipes';
import { labelOrder, listItems, lists } from './shopping';
import { staleFiles, writeZip, type ZipSource } from './zip-stream';

/**
 * Recipes with their photos and attachments as a zip Ladlewell can import again, and with every recipe also their
 * journals and the household's plan, shopping lists, pantry and cookbooks. It's written to a temporary file a recipe at a time, so other requests are answered in between and
 * no library is too large; the file goes once it has been sent, which `onSent` hears of.
 */
export async function exportAll(userId: string | null, ids?: string[], householdId = 'home', onSent = () => {}): Promise<{ stream: ReadableStream<Uint8Array>; size: number }> {
	const left = readdirSync(DATA_DIR).filter((f) => /^\.export-.*\.zip$/.test(f)).map((f) => join(DATA_DIR, f));
	await Promise.all((await staleFiles(left)).map((f) => rm(f, { force: true })));
	const path = join(DATA_DIR, `.export-${crypto.randomUUID()}.zip`);
	try {
		await writeZip(path, contents(userId, ids, householdId));
		const { size } = await stat(path);
		const file = createReadStream(path);
		file.once('close', () => {
			onSent();
			void rm(path, { force: true }).catch(() => {});
		});
		return { stream: Readable.toWeb(file) as ReadableStream<Uint8Array>, size };
	} catch (e) {
		await rm(path, { force: true });
		throw e;
	}
}

async function* contents(userId: string | null, ids: string[] | undefined, householdId: string): AsyncGenerator<ZipSource> {
	const files: Files = { photos: new Set(), attachments: new Set() };
	yield { name: 'ladlewell.json', data: json(userId, ids, householdId, files) };
	for (const p of files.photos) yield { name: `images/${p}`, path: join(IMAGE_DIR, p) };
	for (const a of files.attachments) yield { name: `assets/${a}`, path: join(ASSET_DIR, a) };
}

type Files = { photos: Set<string>; attachments: Set<string> };

/** Who wrote a journal entry is `mine` or not: names of accounts mean nothing on another server, so others' go along as text. */
const journalOf = (recipeId: string, userId: string | null) =>
	all<{ id: string; kind: string; subject: string; body: string; at: string; image: string | null; mine: number; who: string | null }>(
		`SELECT j.id, j.kind, j.subject, j.body, j.at, j.image, j.user_id IS NOT NULL AND j.user_id IS ? AS mine, u.name AS who
		 FROM journal j LEFT JOIN users u ON u.id = j.user_id WHERE j.recipe_id = ? ORDER BY j.at, j.rowid`, userId, recipeId
	).map(({ mine, ...j }) => ({ ...j, mine: !!mine }));

/** The recipes and the rest as JSON, noting the files they need in `files`. */
async function* json(userId: string | null, ids: string[] | undefined, householdId: string, files: Files): AsyncGenerator<Uint8Array> {
	const bytes = (s: string) => new TextEncoder().encode(s);
	// Only recipes the household may see, whether named or all of them.
	const v = recipeWhere({ ids, visibleTo: householdId });
	const list = all<{ id: string }>(`SELECT r.id FROM recipes r WHERE ${v.sql} ORDER BY r.created_at`, ...v.params);
	const mealPlan = ids ? [] : all(
		`SELECT m.date, m.meal, m.recipe_id AS recipeId, m.title, m.note, m.scale, m.series_id AS series FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id AND ${VISIBLE_TO('m.household_id')}
		 WHERE m.household_id = ? AND (m.recipe_id IS NULL OR r.id IS NOT NULL) AND r.deleted_at IS NULL ORDER BY m.date, m.rowid`, householdId
	);
	const pantry = ids ? [] : all('SELECT food, quantity, unit, minimum_quantity AS minimumQuantity, location, expires_on AS expiresOn, note FROM pantry_items WHERE household_id = ?', householdId);
	const shoppingLists = ids ? [] : lists(householdId).map((l) => ({
		name: l.name, labelOrder: labelOrder(l.id),
		items: listItems(l.id).sort((a, b) => a.position - b.position).map(({ checked, quantity, unit, food, note, aisle }) => ({ checked: !!checked, quantity, unit, food, note, aisle }))
	}));
	const books = ids ? [] : cookbooks({ isAdmin: false, householdId }).map(({ name, description, filter, householdId: own }) => ({ name, description, filter, shared: !own }));
	yield bytes(`{"app":"ladlewell","version":1,"exportedAt":${JSON.stringify(new Date().toISOString())},\n"recipes":[`);
	let first = true;
	for (const { id } of list) {
		await nextTurn();
		const r = getRecipe(id, userId);
		if (!r) continue;
		if (r.image) files.photos.add(r.image);
		const attachments = all<{ name: string; mime: string; file: string }>('SELECT name, mime, file FROM recipe_assets WHERE recipe_id = ? ORDER BY created_at, rowid', id);
		for (const a of attachments) files.attachments.add(a.file);
		// Some recipes are for passing on; the journal is the household's own. Where another household turned comments
		// off, the recipe's page hides them from this one, and so does its export.
		const hidden = !!r.settings.disableComments && r.householdId !== householdId;
		const journal = ids ? [] : journalOf(id, userId).filter((j) => !hidden || j.mine || j.kind === 'made');
		// The person's own rating: without one, a recipe shows the average of everyone's.
		const rating = get<{ rating: number | null }>('SELECT rating FROM user_recipes WHERE user_id = ? AND recipe_id = ?', userId, id)?.rating ?? null;
		for (const j of journal) if (j.image) files.photos.add(j.image);
		yield bytes((first ? '\n' : ',\n') + JSON.stringify({ ...r, rating, attachments, journal }));
		first = false;
	}
	yield bytes(`\n],\n"mealPlan":${JSON.stringify(mealPlan)},\n"pantry":${JSON.stringify(pantry)},\n"shoppingLists":${JSON.stringify(shoppingLists)},\n"cookbooks":${JSON.stringify(books)}}\n`);
}
