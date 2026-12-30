import { all, get, run, tx, uid } from './db';
import { jsonListStrict } from './json';
import { slugify, termSlug } from '$lib/format';
import { cleanExtras } from '$lib/extras';
import { recipeTooLong } from '$lib/limits';
import { importFoodSubstitutes, metaFor, normalizeIngredient } from './foods';
import { randomToken } from './settings';
import { householdPreferences, libraryVisible, mayEditRecords } from './households';
import { permissionsOf } from './auth';
import { MAX_FILTER } from '$lib/types';
import { removeImage, storeImage } from './images';
import { removeAsset } from './assets';
import { emitRecipe } from './webhooks';
import { recipeWhere, type RecipeFilter } from './recipe-filter';
import { closeWords } from './fuzzy';
import { limitsFromParams, positive } from '$lib/costing';
import { keepVersion, recipeVersion } from './recipe-history';
import { ensureProfiles, refreshProfile, storedProfile } from './diet';
import { isAllergen, isDiet, type Diet } from '$lib/diet';
import type { Ingredient, Note, Recipe, RecipeDraft, RecipeSettings, RecipeSummary, RecipeSwitch, Step } from '$lib/types';

function uniqueSlug(name: string, exceptId?: string): string {
	const base = slugify(name);
	if (!slugTaken(base, exceptId)) return base;
	// Those numbered already, in one go: a thousand recipes of one name would otherwise each try every number.
	const used = new Set(all<{ slug: string }>('SELECT slug FROM recipes WHERE slug > ? AND slug < ? AND id != ?', `${base}-`, `${base}.`, exceptId ?? '').map((r) => r.slug));
	for (let i = 2; ; i++) {
		const slug = `${base}-${i}`;
		if (!used.has(slug) && !slugTaken(slug, exceptId)) return slug;
	}
}

/** Whether a slug names another recipe, by its slug or its id: addresses take either. */
const slugTaken = (slug: string, exceptId = '') => !!get('SELECT 1 FROM recipes WHERE (slug = ? OR id = ?) AND id != ?', slug, slug, exceptId);

export function termId(kind: 'tag' | 'category' | 'tool', name: string): string {
	const clean = name.trim().replace(/\s+/g, ' ');
	const slug = termSlug(clean);
	const hit = get<{ id: string }>('SELECT id FROM terms WHERE kind = ? AND slug = ?', kind, slug);
	if (hit) return hit.id;
	const id = uid();
	run('INSERT INTO terms (id, kind, name, slug) VALUES (?, ?, ?, ?)', id, kind, clean, slug);
	return id;
}

/** Whether this account may change the food records everyone uses, see mayEditRecords. */
function editsRecords(userId: string): boolean {
	const u = get<{ household_id: string } & Parameters<typeof permissionsOf>[0]>('SELECT * FROM users WHERE id = ?', userId);
	return !!u && mayEditRecords({ isAdmin: !!u.is_admin, householdId: u.household_id, can: permissionsOf(u) });
}

const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v: unknown) => (v == null ? null : String(v).trim() || null);

export interface SaveOptions {
	id?: string;
	userId?: string | null;
	importSource?: string | null;
	externalId?: string | null;
	slug?: string | null;
	/** The household a new recipe belongs to; by default the one of userId */
	householdId?: string | null;
	/** The recipe this one is a copy of, whose links to recipes in the trash it keeps */
	copyOf?: string;
	/** Other recipes it may link to although they're in the trash: those an earlier version linked to */
	links?: string[];
}

/** Create (no opts.id) or fully replace a recipe and its children. Returns { id, slug }. */
export function saveRecipe(d: RecipeDraft, opts: SaveOptions = {}): { id: string; slug: string } {
	if (recipeTooLong(d)) throw new Error('That’s too long to be one recipe.');
	return tx(() => {
		const name = d.name?.trim() || 'Untitled recipe';
		const existing = opts.id ? get<{ id: string; slug: string }>('SELECT id, slug FROM recipes WHERE id = ?', opts.id) : undefined;
		const id = existing?.id ?? opts.id ?? uid();
		const preferred = opts.slug ? slugify(opts.slug) : null;
		const slug =
			preferred && !slugTaken(preferred, id)
				? preferred
				: existing && slugify(name) === existing.slug.replace(/-\d+$/, '')
					? existing.slug
					: uniqueSlug(name, id);
		// A new recipe starts from its household's defaults; settings it brings (an import, a copy) win.
		const householdId = existing ? null : (opts.householdId ?? (opts.userId ? get<{ h: string }>('SELECT household_id AS h FROM users WHERE id = ?', opts.userId)?.h : null) ?? null);
		const defaults = existing ? null : householdPreferences(householdId).recipeDefaults;
		const settings: RecipeSettings = existing
			? (d.settings ?? JSON.parse(String(get<{ settings: string }>('SELECT settings FROM recipes WHERE id = ?', id)?.settings ?? '{}')))
			: { ...switchesToSettings(defaults!), ...(d.settings ?? {}) };
		const fields = [
			slug, name, d.description?.trim() ?? '', str(d.sourceUrl), num(d.prepMinutes), num(d.cookMinutes),
			num(d.totalMinutes), num(d.servings), str(d.yieldText), str(d.cookTemp),
			d.nutrition && Object.values(d.nutrition).some(Boolean) ? JSON.stringify(d.nutrition) : null,
			JSON.stringify(settings),
			JSON.stringify(d.extras === undefined && existing ? readExtras(get<{ extras: string }>('SELECT extras FROM recipes WHERE id = ?', id)?.extras) : cleanExtras(d.extras))
		];
		// What it linked to before, as saving replaces the lines that say so.
		const linked = all<{ id: string }>('SELECT DISTINCT ref_recipe_id AS id FROM recipe_ingredients WHERE recipe_id = ? AND ref_recipe_id IS NOT NULL', opts.copyOf ?? id).map((r) => r.id).concat(opts.links ?? []);
		if (existing) {
			keepVersion(getRecipe(id, null, { trashed: true })!, opts.userId ?? null);
			run(
				`UPDATE recipes SET slug=?, name=?, description=?, source_url=?, prep_minutes=?, cook_minutes=?, total_minutes=?,
				 servings=?, yield_text=?, cook_temp=?, nutrition=?, settings=?, extras=?, updated_at=datetime('now') WHERE id=?`,
				...fields, id
			);
			for (const t of ['recipe_ingredients', 'recipe_steps', 'recipe_notes', 'recipe_terms']) run(`DELETE FROM ${t} WHERE recipe_id = ?`, id);
		} else {
			run(
				`INSERT INTO recipes (slug, name, description, source_url, prep_minutes, cook_minutes, total_minutes, servings,
				 yield_text, cook_temp, nutrition, settings, extras, id, created_by, import_source, external_id, household_id, created_at)
				 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, coalesce(?, datetime('now')))`,
				...fields, id, opts.userId ?? null, opts.importSource ?? null, opts.externalId ?? null, householdId, normalizeDate(d.createdAt)
			);
			if (defaults!.public) setShared(id, true);
		}
		// Stored positions are compact, so step links are re-pointed from draft indexes to stored ones.
		const stored = new Map<number, number>();
		const substitutes: [string, string[]][] = [];
		(d.ingredients ?? []).forEach((raw, n) => {
			if (!raw.food && !raw.note && !raw.originalText) return;
			stored.set(n, stored.size);
			n = stored.size - 1;
			// Plurals, aliases and abbreviations become their food or unit record's name.
			const i = normalizeIngredient({ ...raw, quantity: num(raw.quantity) || null, unit: str(raw.unit), food: str(raw.food) });
			const ref = i.refSlug || i.refName ? resolveRef(i.refSlug ?? i.refName!, id, linked) : null;
			const subs = cleanList(i.substitutes);
			run(
				'INSERT INTO recipe_ingredients (recipe_id, position, section, quantity, unit, food, note, original_text, ref_recipe_id, substitutes, ref_share) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
				id, n, str(i.section), i.quantity, i.unit, i.food, str(i.note), str(i.originalText), ref, subs.length ? JSON.stringify(subs) : null,
				i.refSlug || i.refName ? readShare(i.refShare) : null
			);
			if (i.food && i.foodSubstitutes?.length) substitutes.push([i.food, cleanList(i.foodSubstitutes)]);
		});
		if (substitutes.length && (!opts.userId || editsRecords(opts.userId))) importFoodSubstitutes(substitutes);
		(d.steps ?? []).forEach((s, n) => {
			if (!s.text?.trim()) return;
			const refs = Array.isArray(s.ingredients) ? [...new Set(s.ingredients.map((k) => stored.get(Number(k))).filter((k) => k !== undefined))] : null;
			run('INSERT INTO recipe_steps (recipe_id, position, section, text, timer_seconds, ingredient_refs) VALUES (?,?,?,?,?,?)',
				id, n, str(s.section), s.text.trim(), num(s.timerSeconds), refs ? JSON.stringify(refs) : null);
		});
		(d.notes ?? []).forEach((note, n) => {
			if (!note.text?.trim() && !note.title?.trim()) return;
			run('INSERT INTO recipe_notes (recipe_id, position, title, text) VALUES (?,?,?,?)', id, n, note.title ?? '', note.text ?? '');
		});
		const terms = [
			...(d.tags ?? []).map((t) => ['tag', t] as const),
			...(d.categories ?? []).map((t) => ['category', t] as const),
			...(d.tools ?? []).map((t) => ['tool', t] as const)
		];
		for (const [kind, name] of terms) {
			if (!name?.trim()) continue;
			run('INSERT OR IGNORE INTO recipe_terms (recipe_id, term_id) VALUES (?, ?)', id, termId(kind, name));
		}
		refreshProfile(id);
		return { id, slug };
	});
}

const readExtras = (raw: unknown): Record<string, string> => {
	try {
		return cleanExtras(JSON.parse(String(raw || '{}')));
	} catch {
		return {};
	}
};

/** A number of batches worth keeping, or null for "work it out". */
export const readShare = (v: unknown): number | null => {
	const n = positive(v);
	return n && n <= 1000 ? n : null;
};

const cleanList = (v: unknown): string[] =>
	Array.isArray(v) ? [...new Set(v.map((x) => String(x ?? '').trim().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 20) : [];

/**
 * The sub-recipe an ingredient line names: one the recipe's own household may see, or else one in the trash that the
 * recipe already `linked` to, so the link works again once that's restored.
 */
function resolveRef(key: string, selfId: string, linked: string[]): string | null {
	const k = key.trim();
	// A name in another script has no letters left in its slug, which would then name some other recipe.
	const slug = slugify(k) === termSlug(k) ? slugify(k) : k;
	const v = recipeWhere({ visibleTo: get<{ h: string | null }>('SELECT household_id AS h FROM recipes WHERE id = ?', selfId)?.h });
	const named = (w: { sql: string; params: unknown[] }) => get<{ id: string }>(
		`SELECT r.id FROM recipes r WHERE (r.slug = ? OR r.slug = ? OR r.name = ? COLLATE NOCASE) AND r.id != ? AND ${w.sql}`, k, slug, k, selfId, ...w.params
	)?.id;
	return named(v) ?? named(recipeWhere({ ids: linked, trashed: true })) ?? null;
}

function normalizeDate(v: unknown): string | null {
	if (!v) return null;
	const d = new Date(String(v));
	if (isNaN(d.getTime())) return null;
	return d.toISOString().replace('T', ' ').slice(0, 19);
}

export function setRecipeImage(id: string, image: string | null) {
	run('UPDATE recipes SET image = ? WHERE id = ?', image, id);
}

/**
 * Store a recipe's photo and point the recipe at it, taking the file of the photo it replaces with it.
 * Returns the new file name, or null when the bytes aren't an image: nothing stored, nothing changed.
 */
export function attachImage(recipeId: string, bytes: Uint8Array): string | null {
	const name = storeImage(recipeId, bytes);
	if (!name) return null;
	const old = get<{ image: string | null }>('SELECT image FROM recipes WHERE id = ?', recipeId)?.image ?? null;
	try {
		setRecipeImage(recipeId, name);
	} catch (e) {
		// The recipe never kept this name: take the file back rather than leave it orphaned.
		try {
			removeImage(name);
		} catch {
			/* it stays for Maintenance's unused-file cleanup */
		}
		throw e;
	}
	if (old && old !== name) removeImage(old);
	return name;
}

/**
 * Make a recipe what it was in one of its earlier versions, photo included. It's saved like any other edit, so what it
 * was until now becomes a version too. Null when there's no such version.
 */
export function restoreVersion(recipeId: string, versionId: number, userId: string): { id: string; slug: string; name: string } | null {
	return tx(() => {
		const v = recipeVersion(recipeId, versionId);
		if (!v) return null;
		const links: string[] = [];
		const ingredients = v.data.ingredients.map(({ refId, ...i }) => {
			const now = refId && get<{ slug: string }>('SELECT slug FROM recipes WHERE id = ?', refId);
			if (now) links.push(refId);
			return now ? { ...i, refSlug: now.slug } : i;
		});
		const saved = saveRecipe({ ...v.data, ingredients }, { id: recipeId, userId, links });
		setRecipeImage(recipeId, v.image);
		return { ...saved, name: v.data.name };
	});
}

function termsFor(recipeId: string) {
	const rows = all<{ kind: string; name: string }>(
		'SELECT t.kind, t.name FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = ? ORDER BY t.name',
		recipeId
	);
	return {
		tags: rows.filter((r) => r.kind === 'tag').map((r) => r.name),
		categories: rows.filter((r) => r.kind === 'category').map((r) => r.name),
		tools: rows.filter((r) => r.kind === 'tool').map((r) => r.name)
	};
}

/** Whether there are any recipes at all. */
export function hasRecipes(householdId?: string | null) {
	const v = recipeWhere({ visibleTo: householdId });
	return !!get(`SELECT 1 FROM recipes r WHERE ${v.sql} LIMIT 1`, ...v.params);
}

/** Recipes that use this one as a sub-recipe in an ingredient line. */
export function recipesUsing(recipeId: string, householdId?: string | null) {
	const v = recipeWhere({ visibleTo: householdId });
	return all<{ slug: string; name: string }>(
		`SELECT DISTINCT r.slug, r.name FROM recipe_ingredients i JOIN recipes r ON r.id = i.recipe_id WHERE i.ref_recipe_id = ? AND ${v.sql} ORDER BY r.name`, recipeId, ...v.params
	);
}

/** The ids of the recipes a household added. */
export const recipeIdsOf = (householdId: string) => all<{ id: string }>('SELECT id FROM recipes WHERE household_id = ?', householdId).map((r) => r.id);

/** The household a person belongs to. */
export const householdOf = (userId: string) => get<{ h: string }>('SELECT household_id AS h FROM users WHERE id = ?', userId)?.h ?? null;

/** Whether people in a household may see this recipe (no household: anyone may). */
export function recipeVisible(recipeId: string, householdId: string | null | undefined): boolean {
	const r = get<{ h: string | null }>('SELECT household_id AS h FROM recipes WHERE id = ? AND deleted_at IS NULL', recipeId);
	return !!r && libraryVisible(r.h, householdId);
}

/** The id of the recipe a slug or id names, or null; with a household, only a recipe it may see. */
export function findRecipeId(slugOrId: string, householdId?: string | null): string | null {
	const id = get<{ id: string }>('SELECT id FROM recipes WHERE (slug = ? OR id = ?) AND deleted_at IS NULL ORDER BY id = ? DESC', slugOrId, slugOrId, slugOrId)?.id ?? null;
	return id && (householdId === undefined || recipeVisible(id, householdId)) ? id : null;
}

type RecipeRow = {
	id: string; slug: string; name: string; description: string;
	image: string | null; source_url: string | null;
	prep_minutes: number | null; cook_minutes: number | null; total_minutes: number | null;
	servings: number | null; yield_text: string | null; cook_temp: string | null; nutrition: string | null;
	settings: string; extras: string;
	created_at: string; updated_at: string; import_source: string | null; created_by: string | null;
	household_id: string | null;
};
type IngredientRow = { section: string | null; quantity: number | null; unit: string | null; food: string | null; note: string | null; original_text: string | null; ref_slug: string | null; ref_name: string | null; ref_owner: string | null; substitutes: string | null; ref_share: number | null };
type StepRow = { section: string | null; text: string; timer_seconds: number | null; ingredient_refs: string | null };

/** A recipe by slug or id, or null. A recipe in the trash is null too, unless asked for with `trashed`. */
export function getRecipe(slugOrId: string, userId?: string | null, opts: { trashed?: boolean } = {}): Recipe | null {
	const r = get<RecipeRow>(`SELECT * FROM recipes WHERE (slug = ? OR id = ?)${opts.trashed ? '' : ' AND deleted_at IS NULL'} ORDER BY id = ? DESC`, slugOrId, slugOrId, slugOrId);
	if (!r) return null;
	// Without a person it's for the recipe's own household's use, as when its history is kept.
	const viewer = userId ? householdOf(userId) : r.household_id;
	const mine = userId ? get<{ rating: number | null; favorite: number }>('SELECT rating, favorite FROM user_recipes WHERE user_id = ? AND recipe_id = ?', userId, r.id) : undefined;
	const avg = get<{ r: number | null }>('SELECT avg(rating) AS r FROM user_recipes WHERE recipe_id = ? AND rating > 0', r.id);
	const lastMade = get<{ at: string | null }>("SELECT max(at) AS at FROM journal WHERE recipe_id = ? AND kind = 'made'", r.id);
	return {
		id: r.id,
		slug: r.slug,
		name: r.name,
		description: r.description,
		image: r.image,
		sourceUrl: r.source_url,
		prepMinutes: r.prep_minutes,
		cookMinutes: r.cook_minutes,
		totalMinutes: r.total_minutes,
		servings: r.servings,
		yieldText: r.yield_text,
		cookTemp: r.cook_temp,
		nutrition: r.nutrition ? JSON.parse(r.nutrition) : null,
		ingredients: all<IngredientRow>(
			'SELECT i.*, x.slug AS ref_slug, x.name AS ref_name, x.household_id AS ref_owner FROM recipe_ingredients i LEFT JOIN recipes x ON x.id = i.ref_recipe_id WHERE i.recipe_id = ? ORDER BY i.position',
			r.id
		).map(
			(i): Ingredient => ({
				section: i.section, quantity: i.quantity, unit: i.unit, food: i.food, note: i.note, originalText: i.original_text,
				...(i.ref_slug && libraryVisible(i.ref_owner, viewer) ? { refSlug: i.ref_slug, refName: i.ref_name, ...(i.ref_share ? { refShare: i.ref_share } : {}) } : {}),
				...(i.substitutes ? { substitutes: jsonListStrict(i.substitutes) } : {}),
				...withMeta(i.food, i.unit)
			})
		),
		steps: all<StepRow>('SELECT * FROM recipe_steps WHERE recipe_id = ? ORDER BY position', r.id).map(
			(s): Step => ({ section: s.section, text: s.text, timerSeconds: s.timer_seconds, ...(s.ingredient_refs ? { ingredients: JSON.parse(s.ingredient_refs) } : {}) })
		),
		notes: all<Note>('SELECT title, text FROM recipe_notes WHERE recipe_id = ? ORDER BY position', r.id),
		...termsFor(r.id),
		extras: readExtras(r.extras),
		rating: mine?.rating ?? (avg?.r ? Math.round(avg.r * 2) / 2 : null),
		favorite: !!mine?.favorite,
		lastMade: lastMade?.at ?? null,
		createdAt: r.created_at,
		updatedAt: r.updated_at,
		importSource: r.import_source,
		settings: JSON.parse(r.settings || '{}'),
		createdBy: r.created_by,
		householdId: r.household_id ?? null,
		...storedProfile(r.id)
	};
}

function withMeta(food: string | null, unit: string | null) {
	const meta = metaFor(food, unit);
	return meta ? { meta } : {};
}

export const SORTS = ['recent', 'updated', 'made', 'name', 'rating', 'quick', 'random'] as const;
export type Sort = (typeof SORTS)[number];

/** A page of the library: a filter plus whose favorites and ratings, order and paging. */
export interface ListQuery extends Omit<RecipeFilter, 'favoritedBy'> {
	favorites?: boolean;
	/** With favorites: whose favorites (a user id); the viewer's own when left out */
	favoritesOf?: string | null;
	/** Whose ratings the results show and sort by; the viewer's own (or the average) when left out */
	ratingsOf?: string | null;
	/** A second filter the results must also match, such as a cookbook's around a search */
	within?: RecipeFilter;
	/** When nothing matches the search text as typed, look for close spellings and the words in any order */
	fuzzy?: boolean;
	sort?: Sort;
	/** With sort "random": the same seed gives the same order, so "Show more" carries on without repeats */
	seed?: number;
	limit?: number;
	offset?: number;
}

const listParam = (p: URLSearchParams, k: string) => [...new Set(p.getAll(k).map((v) => v.trim()).filter(Boolean))].slice(0, MAX_FILTER);

/** The most recipes one API answer holds. */
const MAX_PAGE = 200;
/** ?limit= and ?offset= as whole numbers, never past the maximum; anything else reads as left out. */
export function pageFromParams(p: URLSearchParams): { limit: number; offset: number } {
	const whole = (k: string, dflt: number) => {
		const n = Number(p.get(k)?.trim() || NaN);
		return Number.isSafeInteger(n) && n >= 0 ? n : dflt;
	};
	return { limit: Math.min(whole('limit', 60), MAX_PAGE), offset: whole('offset', 0) };
}

/** The library's filters as they travel in a URL: repeated tag=, category=, tool=, food=, each with an optional …Mode=all. */
export function queryFromParams(p: URLSearchParams) {
	const sort = (SORTS as readonly string[]).includes(p.get('sort') ?? '') ? (p.get('sort') as Sort) : 'recent';
	const seed = Number(p.get('seed'));
	return {
		q: p.get('q') ?? '',
		tags: listParam(p, 'tag'),
		categories: listParam(p, 'category'),
		tools: listParam(p, 'tool'),
		foods: listParam(p, 'food'),
		tagsAll: p.get('tagMode') === 'all',
		categoriesAll: p.get('categoryMode') === 'all',
		toolsAll: p.get('toolMode') === 'all',
		foodsAll: p.get('foodMode') === 'all',
		diet: isDiet(p.get('diet')) ? (p.get('diet') as Diet) : undefined,
		// Only allergens it knows, so an unknown one neither filters nor counts as a filter.
		without: listParam(p, 'without').filter(isAllergen),
		/** maxCalories=600, minProtein=20 …, per serving */
		nutrition: limitsFromParams(p),
		favorites: !!p.get('favorites') && p.get('favorites') !== '0',
		/** favorites=<user name>: someone else's favorites (checked against who may see them by the caller) */
		favoritesOf: p.get('favorites') && p.get('favorites') !== '1' && p.get('favorites') !== '0' ? p.get('favorites')!.trim() : '',
		sort,
		seed: sort === 'random' ? (Number.isInteger(seed) && seed > 0 ? normSeed(seed) : 1 + Math.floor(Math.random() * 999_999)) : undefined
	};
}

/** Any positive seed → 1…999999 (never 0, which would mean "no seed"). */
const normSeed = (n: number) => ((Math.floor(n) - 1) % 999_999) + 1;

type ListRow = { id: string; slug: string; name: string; description: string; image: string | null; minutes: number | null; rating: number | null; favorite: number | null; tags: string | null };

export function listRecipes(userId: string | null, query: ListQuery = {}): { items: RecipeSummary[]; total: number; close?: true } {
	// A query is a filter too; "favorites" means the viewer's own unless it names someone (none without an account).
	// Someone signed in sees only the recipes their household may see.
	ensureProfiles();
	const visibleTo = query.visibleTo !== undefined ? query.visibleTo : userId ? householdOf(userId) : null;
	const filter: RecipeFilter = { ...query, visibleTo, favoritedBy: query.favorites ? query.favoritesOf || userId : undefined };
	const count = (w: { sql: string; params: unknown[] }) => get<{ n: number }>(`SELECT count(*) AS n FROM recipes r WHERE ${w.sql}`, ...w.params)?.n ?? 0;
	let where = recipeWhere(filter, query.within);
	let total = count(where);
	let close = false;
	if (!total && query.fuzzy && query.q?.trim()) {
		// Spellings come only from recipes the other filters allow, so none hint at a recipe that isn't theirs to see.
		const words = closeWords(query.q, recipeWhere({ ...filter, q: null }, query.within));
		if (words) {
			where = recipeWhere({ ...filter, q: null, words }, query.within);
			total = count(where);
			close = total > 0;
		}
	}
	const { sql, params } = where;
	const w = `WHERE ${sql}`;
	// A seeded shuffle: a fixed permutation of rowids per seed, so pages don't repeat.
	const seed = normSeed(Math.max(1, query.seed ?? 1));
	const order =
		{
			recent: 'r.created_at DESC',
			updated: 'r.updated_at DESC',
			made: 'last_made IS NULL, last_made DESC, r.name COLLATE NOCASE',
			name: 'r.name COLLATE NOCASE',
			rating: 'rating IS NULL, rating DESC, r.name',
			quick: 'coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes) IS NULL, coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes)',
			random: query.seed ? `(r.rowid * ${seed * 2 + 1} + ${seed}) % 1000003, r.rowid` : 'random()'
		}[query.sort ?? 'recent'] ?? 'r.created_at DESC';
	const rows = all<ListRow>(
		`SELECT r.id, r.slug, r.name, r.description, r.image,
		   coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes, r.cook_minutes, r.prep_minutes) AS minutes,
		   ${query.ratingsOf
				? '(SELECT rating FROM user_recipes WHERE recipe_id = r.id AND user_id = ? AND rating > 0)'
				: 'coalesce((SELECT rating FROM user_recipes WHERE recipe_id = r.id AND user_id = ?), (SELECT avg(rating) FROM user_recipes WHERE recipe_id = r.id AND rating > 0))'} AS rating,
		   (SELECT favorite FROM user_recipes WHERE recipe_id = r.id AND user_id = ?) AS favorite,
		   (SELECT max(at) FROM journal j WHERE j.recipe_id = r.id AND j.kind = 'made') AS last_made,
		   (SELECT group_concat(t.name, '|') FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = r.id AND t.kind = 'tag') AS tags
		 FROM recipes r ${w} ORDER BY ${order} LIMIT ? OFFSET ?`,
		query.ratingsOf || userId, userId, ...params, query.limit ?? 60, query.offset ?? 0
	);
	return {
		total,
		...(close ? { close: true as const } : {}),
		items: rows.map((r) => ({
			id: r.id, slug: r.slug, name: r.name, description: r.description, image: r.image,
			totalMinutes: r.minutes, rating: r.rating ? Math.round(r.rating * 2) / 2 : null,
			favorite: !!r.favorite, tags: r.tags ? String(r.tags).split('|') : []
		}))
	};
}

/** Foods that appear in recipes, with how many recipes use each: for the library's food filter. */
export function listRecipeFoods(householdId?: string | null) {
	const v = recipeWhere({ visibleTo: householdId });
	return all<{ name: string; count: number }>(
		`SELECT min(i.food) AS name, count(DISTINCT i.recipe_id) AS count FROM recipe_ingredients i JOIN recipes r ON r.id = i.recipe_id
		 WHERE i.food IS NOT NULL AND i.food != '' AND ${v.sql} GROUP BY i.food COLLATE NOCASE ORDER BY i.food COLLATE NOCASE LIMIT 2000`,
		...v.params
	);
}

export function setUserRecipe(userId: string, recipeId: string, patch: { rating?: number | null; favorite?: boolean }) {
	run('INSERT OR IGNORE INTO user_recipes (user_id, recipe_id) VALUES (?, ?)', userId, recipeId);
	if (patch.rating !== undefined) run('UPDATE user_recipes SET rating = ? WHERE user_id = ? AND recipe_id = ?', patch.rating, userId, recipeId);
	if (patch.favorite !== undefined) run('UPDATE user_recipes SET favorite = ? WHERE user_id = ? AND recipe_id = ?', patch.favorite, userId, recipeId);
}

/** How long a recipe stays in the trash before it is deleted for good. */
export const TRASH_DAYS = 30;

/**
 * Move a recipe to the trash: it leaves the library, search, plans, lists and the explore pages, but keeps
 * everything (ratings, journal, photos, share link) until it is restored or purged. Webhooks hear it was deleted.
 * False when there was no such recipe, or it was already in the trash.
 */
export function trashRecipe(id: string, userId: string | null): boolean {
	const r = get<{ slug: string; name: string; owner: string | null }>('SELECT slug, name, household_id AS owner FROM recipes WHERE id = ? AND deleted_at IS NULL', id);
	if (!r) return false;
	run("UPDATE recipes SET deleted_at = datetime('now'), deleted_by = ? WHERE id = ?", userId, id);
	// Recipes that use it no longer count what's in it.
	refreshProfile(id);
	emitRecipe('recipe.deleted', r.owner, { slug: r.slug, name: r.name });
	return true;
}

/** Bring a recipe back from the trash, as it was. False when it wasn't in the trash. */
export function restoreRecipe(id: string): boolean {
	const r = get<{ slug: string; name: string; owner: string | null }>('SELECT slug, name, household_id AS owner FROM recipes WHERE id = ? AND deleted_at IS NOT NULL', id);
	if (!r) return false;
	run('UPDATE recipes SET deleted_at = NULL, deleted_by = NULL WHERE id = ?', id);
	refreshProfile(id);
	emitRecipe('recipe.created', r.owner, { slug: r.slug, name: r.name });
	return true;
}

export interface TrashedRecipe {
	id: string;
	slug: string;
	name: string;
	image: string | null;
	deletedAt: string;
	deletedBy: string | null;
	/** Whole days until it is purged (0: at the next tidy-up) */
	daysLeft: number;
	householdId: string | null;
	createdBy: string | null;
	settings: RecipeSettings;
}

/** The recipes in the trash that a household may see, most recently deleted first. */
export function listTrash(householdId: string | null): TrashedRecipe[] {
	const v = recipeWhere({ visibleTo: householdId, trashed: true });
	return all<{ id: string; slug: string; name: string; image: string | null; deleted_at: string; deleted_by: string | null; household_id: string | null; created_by: string | null; settings: string; left: number }>(
		`SELECT r.id, r.slug, r.name, r.image, r.deleted_at, u.name AS deleted_by, r.household_id, r.created_by, r.settings,
		 ? - CAST(julianday('now') - julianday(r.deleted_at) AS INTEGER) AS left
		 FROM recipes r LEFT JOIN users u ON u.id = r.deleted_by WHERE ${v.sql} ORDER BY r.deleted_at DESC, r.name`,
		TRASH_DAYS, ...v.params
	).map((r) => ({
		id: r.id, slug: r.slug, name: r.name, image: r.image, deletedAt: r.deleted_at, deletedBy: r.deleted_by, daysLeft: Math.max(0, r.left),
		householdId: r.household_id, createdBy: r.created_by, settings: JSON.parse(r.settings || '{}')
	}));
}

/** How many recipes in the trash a household may see: for the sidebar's Trash link. */
export function trashCount(householdId: string | null): number {
	const v = recipeWhere({ visibleTo: householdId, trashed: true });
	return get<{ n: number }>(`SELECT count(*) AS n FROM recipes r WHERE ${v.sql}`, ...v.params)?.n ?? 0;
}

/** Delete for good the recipes that have been in the trash longer than TRASH_DAYS. Returns how many. */
export function purgeExpiredTrash(days = TRASH_DAYS): number {
	const ids = all<{ id: string }>("SELECT id FROM recipes WHERE deleted_at IS NOT NULL AND deleted_at <= datetime('now', ?)", `-${days} days`);
	for (const { id } of ids) purgeRecipe(id);
	return ids.length;
}

/**
 * Delete a recipe for good, in the trash or not, with everything that hangs off it: its rows (cascaded),
 * its share link (a column) and its photo and attachment files. Webhooks hear about it only if it skipped
 * the trash (they were told when it went in). False when there was no such recipe.
 */
export function purgeRecipe(id: string): boolean {
	const r = get<{ slug: string; name: string; image: string | null; deleted_at: string | null; owner: string | null }>('SELECT slug, name, image, deleted_at, household_id AS owner FROM recipes WHERE id = ?', id);
	if (!r) return false;
	const files = all<{ file: string }>('SELECT file FROM recipe_assets WHERE recipe_id = ?', id).map((a) => a.file);
	const images = new Set([r.image, ...all<{ image: string | null }>('SELECT DISTINCT image FROM recipe_versions WHERE recipe_id = ?', id).map((v) => v.image)]);
	run('DELETE FROM recipes WHERE id = ?', id);
	// The recipe is gone either way; a file that can't be deleted is left for Maintenance's unused-file cleanup.
	for (const remove of [...[...images].map((f) => () => removeImage(f)), ...files.map((f) => () => removeAsset(f))]) {
		try {
			remove();
		} catch (e) {
			console.warn(`Couldn't delete a file of recipe ${r.slug}: ${(e as Error).message}`);
		}
	}
	if (!r.deleted_at) emitRecipe('recipe.deleted', r.owner, { slug: r.slug, name: r.name });
	return true;
}

/** The terms of a kind that recipes use, with counts; with publicOnly, only those public recipes use; with visibleTo, those a household may see. */
export function listTerms(kind: 'tag' | 'category' | 'tool', opts: { publicOnly?: boolean; visibleTo?: string | null } = {}) {
	const v = recipeWhere({ publicOnly: opts.publicOnly, visibleTo: opts.visibleTo });
	return all<{ name: string; slug: string; count: number }>(
		`SELECT t.name, t.slug, count(r.id) AS count FROM terms t LEFT JOIN recipe_terms rt ON rt.term_id = t.id
		 LEFT JOIN recipes r ON r.id = rt.recipe_id AND ${v.sql}
		 WHERE t.kind = ? GROUP BY t.id HAVING count > 0 ORDER BY t.name COLLATE NOCASE`,
		...v.params, kind
	);
}

/** A recipe is public when its Public setting is on, which is when it has a share link. `r` is the recipes table. */

/** Copy a recipe with its photo reference, terms and settings. Returns the new slug. */
export function duplicateRecipe(id: string, userId: string): { id: string; slug: string } | null {
	const r = getRecipe(id, userId);
	if (!r) return null;
	const { id: _i, slug: _s, image, ...draft } = r;
	const created = saveRecipe({ ...draft, name: `${r.name} (copy)`, settings: { ...r.settings, locked: false } }, { userId, copyOf: id });
	if (image) setRecipeImage(created.id, image);
	return created;
}

/**
 * Who can change or delete a recipe: admins always; otherwise not when its household keeps out edits from other
 * households (someone who moved to one included), nor when it's locked (except its creator).
 */
export function canEdit(
	r: { settings: RecipeSettings; createdBy: string | null; householdId?: string | null },
	user: { id: string; isAdmin: boolean; householdId?: string }
) {
	if (user.isAdmin) return true;
	if (r.householdId && user.householdId && r.householdId !== user.householdId && householdPreferences(r.householdId).lockOtherHouseholds) return false;
	return r.createdBy === user.id || !r.settings.locked;
}

/** A recipe's settings as the switches the forms use, "public" being whether it has a share link. */
export function recipeSwitches(r: { id: string; settings: RecipeSettings }): Record<RecipeSwitch, boolean> {
	const s = r.settings;
	return {
		public: !!shareToken(r.id), showAssets: s.showAssets !== false, landscapeView: !!s.landscapeView, disableComments: !!s.disableComments,
		disableAmounts: !!s.disableAmounts, hideNutrition: !!s.hideNutrition, locked: !!s.locked
	};
}

function switchesToSettings(sw: Partial<Record<RecipeSwitch, boolean>>): RecipeSettings {
	const { public: _p, ...rest } = sw;
	return rest;
}

/** Turn some switches on or off for a recipe, leaving the others as they are. */
export function applySwitches(id: string, patch: Partial<Record<RecipeSwitch, boolean>>) {
	const row = get<{ settings: string }>('SELECT settings FROM recipes WHERE id = ?', id);
	if (!row) return;
	const next: RecipeSettings = { ...JSON.parse(row.settings || '{}'), ...switchesToSettings(patch) };
	run('UPDATE recipes SET settings = ? WHERE id = ?', JSON.stringify(next), id);
	if (patch.public !== undefined) setShared(id, patch.public);
}

export function shareToken(id: string): string | null {
	return get<{ t: string | null }>('SELECT share_token AS t FROM recipes WHERE id = ?', id)?.t ?? null;
}

/** Whether a recipe (by slug or id) is public, i.e. has a share link. */
export const isPublic = (slugOrId: string) =>
	!!get<{ t: string | null }>('SELECT share_token AS t FROM recipes WHERE (slug = ? OR id = ?) AND deleted_at IS NULL ORDER BY id = ? DESC', slugOrId, slugOrId, slugOrId)?.t;

/** The recipe a share link points at, or null when the link was turned off. */
export function recipeByShareToken(token: string): Recipe | null {
	const id = token ? get<{ id: string }>('SELECT id FROM recipes WHERE share_token = ?', token)?.id : undefined;
	return id ? getRecipe(id) : null;
}

/** "Public": a recipe's revocable share link. Turning it on keeps an existing link. */
export function setShared(id: string, on: boolean) {
	if (on) run('UPDATE recipes SET share_token = ? WHERE id = ? AND share_token IS NULL', randomToken(16), id);
	else run('UPDATE recipes SET share_token = NULL WHERE id = ?', id);
}

/** Bulk edits from the library's select mode. */
export function bulkTerms(ids: string[], kind: 'tag' | 'category' | 'tool', name: string, remove = false) {
	tx(() => {
		const t = termId(kind, name);
		for (const id of ids) {
			if (remove) run('DELETE FROM recipe_terms WHERE recipe_id = ? AND term_id = ?', id, t);
			else run('INSERT OR IGNORE INTO recipe_terms (recipe_id, term_id) SELECT id, ? FROM recipes WHERE id = ?', t, id);
		}
	});
}

/** Counts for the settings page: the whole collection, and the household's plan. */
export function kitchenStats(householdId: string) {
	const v = recipeWhere({ visibleTo: householdId });
	return get<{ recipes: number; photos: number; cooked: number; planned: number }>(
		`SELECT (SELECT count(*) FROM recipes r WHERE ${v.sql}) AS recipes, (SELECT count(*) FROM recipes r WHERE r.image IS NOT NULL AND ${v.sql}) AS photos,
		 (SELECT count(*) FROM journal j JOIN recipes r ON r.id = j.recipe_id WHERE j.kind = 'made' AND ${v.sql}) AS cooked,
		 (SELECT count(*) FROM meal_plan WHERE household_id = ?) AS planned`,
		...v.params, ...v.params, ...v.params, householdId
	)!;
}

/** The slug of a recipe already imported from this address, if any (with a household, one it may see). */
export function slugForSource(url: string, householdId?: string | null) {
	const v = recipeWhere({ visibleTo: householdId });
	return get<{ slug: string }>(`SELECT r.slug FROM recipes r WHERE r.source_url = ? AND ${v.sql}`, url, ...v.params)?.slug ?? null;
}
