import { all, get, run, tx, uid } from './db';
import { slugify } from '$lib/format';
import { cleanExtras } from '$lib/extras';
import { importFoodSubstitutes, metaFor, normalizeIngredient } from './foods';
import { randomToken } from './settings';
import { householdPreferences } from './households';
import { MAX_FILTER } from '$lib/types';
import { removeImage } from './images';
import { removeAsset } from './assets';
import { emit } from './webhooks';
import type { Ingredient, Note, Recipe, RecipeDraft, RecipeSettings, RecipeSummary, RecipeSwitch, Step } from '$lib/types';

type Row = Record<string, any>;

function uniqueSlug(name: string, exceptId?: string): string {
	const base = slugify(name);
	let slug = base;
	for (let i = 2; ; i++) {
		const hit = get<{ id: string }>('SELECT id FROM recipes WHERE slug = ?', slug);
		if (!hit || hit.id === exceptId) return slug;
		slug = `${base}-${i}`;
	}
}

export function termId(kind: 'tag' | 'category' | 'tool', name: string): string {
	const clean = name.trim().replace(/\s+/g, ' ');
	const slug = slugify(clean);
	const hit = get<{ id: string }>('SELECT id FROM terms WHERE kind = ? AND slug = ?', kind, slug);
	if (hit) return hit.id;
	const id = uid();
	run('INSERT INTO terms (id, kind, name, slug) VALUES (?, ?, ?, ?)', id, kind, clean, slug);
	return id;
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
}

/** Create (no opts.id) or fully replace a recipe and its children. Returns { id, slug }. */
export function saveRecipe(d: RecipeDraft, opts: SaveOptions = {}): { id: string; slug: string } {
	return tx(() => {
		const name = d.name?.trim() || 'Untitled recipe';
		const existing = opts.id ? get<Row>('SELECT id, slug FROM recipes WHERE id = ?', opts.id) : undefined;
		const id = existing?.id ?? opts.id ?? uid();
		const preferred = opts.slug ? slugify(opts.slug) : null;
		const slug =
			preferred && !get('SELECT 1 FROM recipes WHERE slug = ? AND id != ?', preferred, id)
				? preferred
				: existing && slugify(name) === existing.slug.replace(/-\d+$/, '')
					? existing.slug
					: uniqueSlug(name, id);
		// A new recipe starts from its household's defaults; settings it brings (an import, a copy) win.
		const householdId = existing ? null : (opts.householdId ?? (opts.userId ? get<{ h: string }>('SELECT household_id AS h FROM users WHERE id = ?', opts.userId)?.h : null) ?? null);
		const defaults = existing ? null : householdPreferences(householdId).recipeDefaults;
		const settings: RecipeSettings = existing
			? (d.settings ?? JSON.parse(String(get<Row>('SELECT settings FROM recipes WHERE id = ?', id)?.settings ?? '{}')))
			: { ...switchesToSettings(defaults!), ...(d.settings ?? {}) };
		const fields = [
			slug, name, d.description?.trim() ?? '', str(d.sourceUrl), num(d.prepMinutes), num(d.cookMinutes),
			num(d.totalMinutes), num(d.servings), str(d.yieldText), str(d.cookTemp),
			d.nutrition && Object.values(d.nutrition).some(Boolean) ? JSON.stringify(d.nutrition) : null,
			JSON.stringify(settings),
			JSON.stringify(d.extras === undefined && existing ? readExtras(get<Row>('SELECT extras FROM recipes WHERE id = ?', id)?.extras) : cleanExtras(d.extras))
		];
		if (existing) {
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
		(d.ingredients ?? []).forEach((raw, n) => {
			if (!raw.food && !raw.note && !raw.originalText) return;
			stored.set(n, stored.size);
			n = stored.size - 1;
			// Plurals, aliases and abbreviations become their food or unit record's name.
			const i = normalizeIngredient({ ...raw, quantity: num(raw.quantity) || null, unit: str(raw.unit), food: str(raw.food) });
			const ref = i.refSlug || i.refName ? resolveRef(i.refSlug ?? i.refName!, id) : null;
			const subs = cleanList(i.substitutes);
			run(
				'INSERT INTO recipe_ingredients (recipe_id, position, section, quantity, unit, food, note, original_text, ref_recipe_id, substitutes) VALUES (?,?,?,?,?,?,?,?,?,?)',
				id, n, str(i.section), i.quantity, i.unit, i.food, str(i.note), str(i.originalText), ref, subs.length ? JSON.stringify(subs) : null
			);
			if (i.food && i.foodSubstitutes?.length) importFoodSubstitutes(i.food, cleanList(i.foodSubstitutes));
		});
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

const cleanList = (v: unknown): string[] =>
	Array.isArray(v) ? [...new Set(v.map((x) => String(x ?? '').trim().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 20) : [];

function resolveRef(key: string, selfId: string): string | null {
	const k = key.trim();
	const hit = get<{ id: string }>('SELECT id FROM recipes WHERE (slug = ? OR slug = ? OR name = ? COLLATE NOCASE) AND id != ?', k, slugify(k), k, selfId);
	return hit?.id ?? null;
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
export const hasRecipes = () => !!get('SELECT 1 FROM recipes LIMIT 1');

/** Recipes that use this one as a sub-recipe in an ingredient line. */
export const recipesUsing = (recipeId: string) =>
	all<{ slug: string; name: string }>(
		'SELECT DISTINCT r.slug, r.name FROM recipe_ingredients i JOIN recipes r ON r.id = i.recipe_id WHERE i.ref_recipe_id = ? ORDER BY r.name', recipeId
	);

/** The id of the recipe a slug or id names, or null. */
export const findRecipeId = (slugOrId: string) => get<{ id: string }>('SELECT id FROM recipes WHERE slug = ? OR id = ?', slugOrId, slugOrId)?.id ?? null;

export function getRecipe(slugOrId: string, userId?: string | null): Recipe | null {
	const r = get<Row>('SELECT * FROM recipes WHERE slug = ? OR id = ?', slugOrId, slugOrId);
	if (!r) return null;
	const mine = userId ? get<Row>('SELECT rating, favorite FROM user_recipes WHERE user_id = ? AND recipe_id = ?', userId, r.id) : undefined;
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
		ingredients: all<Row>(
			'SELECT i.*, x.slug AS ref_slug, x.name AS ref_name FROM recipe_ingredients i LEFT JOIN recipes x ON x.id = i.ref_recipe_id WHERE i.recipe_id = ? ORDER BY i.position',
			r.id
		).map(
			(i): Ingredient => ({
				section: i.section, quantity: i.quantity, unit: i.unit, food: i.food, note: i.note, originalText: i.original_text,
				...(i.ref_slug ? { refSlug: i.ref_slug, refName: i.ref_name } : {}),
				...(i.substitutes ? { substitutes: JSON.parse(i.substitutes) } : {}),
				...withMeta(i.food, i.unit)
			})
		),
		steps: all<Row>('SELECT * FROM recipe_steps WHERE recipe_id = ? ORDER BY position', r.id).map(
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
		householdId: r.household_id ?? null
	};
}

function withMeta(food: string | null, unit: string | null) {
	const meta = metaFor(food, unit);
	return meta ? { meta } : {};
}

export const SORTS = ['recent', 'updated', 'made', 'name', 'rating', 'quick', 'random'] as const;
export type Sort = (typeof SORTS)[number];

export interface ListQuery {
	q?: string;
	/** Single tag or category slug (older links); merged into the lists below */
	tag?: string;
	category?: string;
	favorites?: boolean;
	/** With favorites: whose favorites (a user id); the viewer's own when left out */
	favoritesOf?: string | null;
	/** Whose ratings the results show and sort by; the viewer's own (or the average) when left out */
	ratingsOf?: string | null;
	/** Only recipes with the Public setting on (a share link): for the explore pages */
	publicOnly?: boolean;
	/** A recipe matches if it has any of the listed terms or foods (all of them with the kind's *All flag, or requireAll) */
	tags?: string[];
	categories?: string[];
	tools?: string[];
	/** Food names, matched against the recipe's ingredient lines (plurals and other names of a food count) */
	foods?: string[];
	requireAll?: boolean;
	tagsAll?: boolean;
	categoriesAll?: boolean;
	toolsAll?: boolean;
	foodsAll?: boolean;
	maxMinutes?: number | null;
	ids?: string[];
	sort?: Sort;
	/** With sort "random": the same seed gives the same order, so "Show more" carries on without repeats */
	seed?: number;
	limit?: number;
	offset?: number;
}

const listParam = (p: URLSearchParams, k: string) => [...new Set(p.getAll(k).map((v) => v.trim()).filter(Boolean))].slice(0, MAX_FILTER);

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
		favorites: !!p.get('favorites') && p.get('favorites') !== '0',
		/** favorites=<user name>: someone else's favorites (checked against who may see them by the caller) */
		favoritesOf: p.get('favorites') && p.get('favorites') !== '1' && p.get('favorites') !== '0' ? p.get('favorites')!.trim() : '',
		sort,
		seed: sort === 'random' ? (Number.isInteger(seed) && seed > 0 ? normSeed(seed) : 1 + Math.floor(Math.random() * 999_999)) : undefined
	};
}

/** Any positive seed → 1…999999 (never 0, which would mean "no seed"). */
const normSeed = (n: number) => ((Math.floor(n) - 1) % 999_999) + 1;

/** A food record goes by its name, plural and other names. `?` is the name to test. */
const RECORD_NAMED = (col: string) => `(${col} = f.name OR ${col} = f.plural COLLATE NOCASE OR EXISTS (SELECT 1 FROM json_each(f.aliases) a WHERE a.value = ${col} COLLATE NOCASE))`;

/** Whether recipe `r` has an ingredient line of a food (by name, plural or another name of its record). Takes foodParams(name). */
export const RECIPE_HAS_FOOD = `EXISTS (SELECT 1 FROM recipe_ingredients i WHERE i.recipe_id = r.id AND (i.food = ? COLLATE NOCASE
	OR EXISTS (SELECT 1 FROM foods f WHERE ${RECORD_NAMED('?')} AND ${RECORD_NAMED('i.food')})))`;
export const foodParams = (food: string) => [food, food, food, food];

export function listRecipes(userId: string | null, query: ListQuery = {}): { items: RecipeSummary[]; total: number } {
	const where: string[] = [];
	const params: unknown[] = [];
	if (query.q?.trim()) {
		const like = `%${query.q.trim().replace(/[%_]/g, '')}%`;
		where.push(`(r.name LIKE ? OR r.description LIKE ? OR EXISTS (SELECT 1 FROM recipe_ingredients i WHERE i.recipe_id = r.id AND (i.food LIKE ? OR i.note LIKE ?))
			OR EXISTS (SELECT 1 FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = r.id AND t.name LIKE ?))`);
		params.push(like, like, like, like, like);
	}
	const merge = (one: string | undefined, many: string[] | undefined) => [...new Set([...(one ? [one] : []), ...(many ?? [])])];
	const groups = [
		['tag', merge(query.tag, query.tags), query.tagsAll],
		['category', merge(query.category, query.categories), query.categoriesAll],
		['tool', query.tools ?? [], query.toolsAll]
	] as const;
	for (const [kind, values, all_] of groups) {
		if (!values.length) continue;
		const has = 'EXISTS (SELECT 1 FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE rt.recipe_id = r.id AND t.kind = ? AND t.slug = ?)';
		where.push('(' + values.map(() => has).join((all_ ?? query.requireAll) ? ' AND ' : ' OR ') + ')');
		for (const v of values) params.push(kind, v);
	}
	if (query.foods?.length) {
		// The food as typed, or the food record it is a plural or other name of.
		// The food as typed, or any line whose food is the same record (its name, plural or another name) on either side.
		where.push('(' + query.foods.map(() => RECIPE_HAS_FOOD).join((query.foodsAll ?? query.requireAll) ? ' AND ' : ' OR ') + ')');
		for (const f of query.foods) params.push(...foodParams(f));
	}
	if (query.maxMinutes) {
		where.push('coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes, r.cook_minutes, r.prep_minutes) <= ?');
		params.push(query.maxMinutes);
	}
	if (query.ids) {
		where.push(`r.id IN (${query.ids.map(() => '?').join(',') || "''"})`);
		params.push(...query.ids);
	}
	if (query.favorites && (query.favoritesOf || userId)) {
		where.push('EXISTS (SELECT 1 FROM user_recipes ur WHERE ur.recipe_id = r.id AND ur.user_id = ? AND ur.favorite = 1)');
		params.push(query.favoritesOf || userId);
	}
	if (query.publicOnly) where.push(PUBLIC_RECIPE);
	const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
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
	const total = get<{ n: number }>(`SELECT count(*) AS n FROM recipes r ${w}`, ...params)?.n ?? 0;
	const rows = all<Row>(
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
		items: rows.map((r) => ({
			id: r.id, slug: r.slug, name: r.name, description: r.description, image: r.image,
			totalMinutes: r.minutes, rating: r.rating ? Math.round(r.rating * 2) / 2 : null,
			favorite: !!r.favorite, tags: r.tags ? String(r.tags).split('|') : []
		}))
	};
}

/** Foods that appear in recipes, with how many recipes use each: for the library's food filter. */
export function listRecipeFoods() {
	return all<{ name: string; count: number }>(
		`SELECT min(food) AS name, count(DISTINCT recipe_id) AS count FROM recipe_ingredients
		 WHERE food IS NOT NULL AND food != '' GROUP BY food COLLATE NOCASE ORDER BY food COLLATE NOCASE LIMIT 2000`
	);
}

export function setUserRecipe(userId: string, recipeId: string, patch: { rating?: number | null; favorite?: boolean }) {
	run('INSERT OR IGNORE INTO user_recipes (user_id, recipe_id) VALUES (?, ?)', userId, recipeId);
	if (patch.rating !== undefined) run('UPDATE user_recipes SET rating = ? WHERE user_id = ? AND recipe_id = ?', patch.rating, userId, recipeId);
	if (patch.favorite !== undefined) run('UPDATE user_recipes SET favorite = ? WHERE user_id = ? AND recipe_id = ?', patch.favorite, userId, recipeId);
}

/**
 * Delete a recipe with everything that hangs off it: its rows (cascaded), its share link (a column),
 * its photo and attachment files, and tell webhooks. False when there was no such recipe.
 */
export function removeRecipe(id: string): boolean {
	const r = get<{ slug: string; name: string; image: string | null }>('SELECT slug, name, image FROM recipes WHERE id = ?', id);
	if (!r) return false;
	const files = all<{ file: string }>('SELECT file FROM recipe_assets WHERE recipe_id = ?', id).map((a) => a.file);
	run('DELETE FROM recipes WHERE id = ?', id);
	removeImage(r.image);
	for (const f of files) removeAsset(f);
	emit('recipe.deleted', { slug: r.slug, name: r.name });
	return true;
}

/** The terms of a kind that recipes use, with counts; with publicOnly, only those public recipes use. */
export function listTerms(kind: 'tag' | 'category' | 'tool', opts: { publicOnly?: boolean } = {}) {
	return all<{ name: string; slug: string; count: number }>(
		`SELECT t.name, t.slug, count(r.id) AS count FROM terms t LEFT JOIN recipe_terms rt ON rt.term_id = t.id
		 LEFT JOIN recipes r ON r.id = rt.recipe_id ${opts.publicOnly ? `AND ${PUBLIC_RECIPE}` : ''}
		 WHERE t.kind = ? GROUP BY t.id HAVING count > 0 ORDER BY t.name COLLATE NOCASE`,
		kind
	);
}

/** A recipe is public when its Public setting is on, which is when it has a share link. `r` is the recipes table. */
export const PUBLIC_RECIPE = 'r.share_token IS NOT NULL';

/** Copy a recipe with its photo reference, terms and settings. Returns the new slug. */
export function duplicateRecipe(id: string, userId: string): { id: string; slug: string } | null {
	const r = getRecipe(id, userId);
	if (!r) return null;
	const { id: _i, slug: _s, image, ...draft } = r;
	const created = saveRecipe({ ...draft, name: `${r.name} (copy)`, settings: { ...r.settings, locked: false } }, { userId });
	if (image) setRecipeImage(created.id, image);
	return created;
}

/**
 * Who can change or delete a recipe: admins always; otherwise not when it's locked (except its creator),
 * nor when its household keeps out edits from other households.
 */
export function canEdit(
	r: { settings: RecipeSettings; createdBy: string | null; householdId?: string | null },
	user: { id: string; isAdmin: boolean; householdId?: string }
) {
	if (user.isAdmin || r.createdBy === user.id) return true;
	if (r.settings.locked) return false;
	if (r.householdId && user.householdId && r.householdId !== user.householdId && householdPreferences(r.householdId).lockOtherHouseholds) return false;
	return true;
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
export const isPublic = (slugOrId: string) => !!get('SELECT 1 FROM recipes WHERE (slug = ? OR id = ?) AND share_token IS NOT NULL', slugOrId, slugOrId);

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
export const kitchenStats = (householdId: string) =>
	get<{ recipes: number; photos: number; cooked: number; planned: number }>(
		`SELECT (SELECT count(*) FROM recipes) AS recipes, (SELECT count(*) FROM recipes WHERE image IS NOT NULL) AS photos,
		 (SELECT count(*) FROM journal WHERE kind = 'made') AS cooked, (SELECT count(*) FROM meal_plan WHERE household_id = ?) AS planned`,
		householdId
	)!;

/** The slug of a recipe already imported from this address, if any. */
export const slugForSource = (url: string) => get<{ slug: string }>('SELECT slug FROM recipes WHERE source_url = ?', url)?.slug ?? null;
