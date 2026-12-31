/**
 * Mealie → Ladlewell.
 *
 * Three ways in, all funnelled through `normalizeMealieRecipe` so they behave identically:
 *  1. Live API (server URL + API token): the most complete — recipes, images, your ratings and
 *     favorites, timeline + comments, meal plans, shopping lists and pantry (fork feature).
 *  2. Admin backup zip (`mealie_*.zip` with database.json + data/): everything, offline.
 *  3. Recipe export zip (`recipes/<slug>/<slug>.json`) or a single recipe JSON file.
 *
 * Handles both camelCase (API) and snake_case (DB / model dumps) field names, Mealie v1–v3.
 */
import { parseDuration, parseIngredient, parseServings, findTimer, cleanText } from '$lib/parse';
import type { Ingredient, Meal, Nutrition, RecipeDraft, RecipeSettings, Step } from '$lib/types';
import { MEALS } from '$lib/types';
import { cleanExtras } from '$lib/extras';
import { download } from '../outbound';
import type {
	ImportBundle, ImportItem, ImportedMealPlanEntry, ImportedPantryItem, ImportedRecipe, ImportedShoppingList
} from './types';
import { groupRows } from './shared';
import { json, type Files } from './zip';

type O = Record<string, any>;

/** Read the first present key among camel/snake spellings. */
function pick(o: O | null | undefined, ...keys: string[]): any {
	if (!o) return undefined;
	for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
	return undefined;
}

const nameOf = (x: any): string | null =>
	x == null ? null : typeof x === 'string' ? x : (x.name ?? x.title ?? null);

export const normId = (id: unknown) => String(id ?? '').replace(/-/g, '').toLowerCase();

function unitName(u: O | null | undefined, qty: number | null): string | null {
	if (!u) return null;
	const useAbbr = pick(u, 'useAbbreviation', 'use_abbreviation');
	const abbr = pick(u, 'abbreviation');
	const plural = pick(u, 'pluralName', 'plural_name');
	if (useAbbr && abbr) return abbr;
	if (qty != null && qty > 1 && plural) return plural;
	return pick(u, 'name') ?? abbr ?? null;
}

function foodName(f: O | null | undefined, qty: number | null): string | null {
	if (!f) return null;
	const plural = pick(f, 'pluralName', 'plural_name');
	if (qty != null && qty > 1 && plural) return plural;
	return pick(f, 'name') ?? null;
}

/** As many substitutes as a food or a line keeps. */
const MAX_SUBSTITUTES = 20;

/** Mealie substitutions ({ substituteFood: { name }, note }) as text: "Greek yogurt (thinned)". */
export function substitutionsOf(list: unknown): string[] {
	if (!Array.isArray(list)) return [];
	return (list as O[])
		.slice()
		.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
		.slice(0, MAX_SUBSTITUTES)
		.map((x) => {
			const food = nameOf(pick(x, 'substituteFood', 'substitute_food'));
			const note = pick(x, 'note') ? String(pick(x, 'note')).trim() : '';
			return food ? (note ? `${food} (${note})` : food) : note;
		})
		.filter(Boolean);
}

export function normalizeMealieIngredients(list: O[], disableAmount = false): Ingredient[] {
	let section: string | null = null;
	return (list ?? []).map((i): Ingredient => {
		const title = pick(i, 'title');
		if (title) section = String(title);
		const rawQty = Number(pick(i, 'quantity') ?? 0);
		const qty = rawQty > 0 ? rawQty : null;
		const unit = pick(i, 'unit');
		const food = pick(i, 'food');
		const note = pick(i, 'note');
		const original = pick(i, 'originalText', 'original_text');
		const referenced = nameOf(pick(i, 'referencedRecipe', 'referenced_recipe'));
		const subs = substitutionsOf(pick(i, 'substitutions'));
		const foodSubs = substitutionsOf(food?.substitutions);
		const extra = { ...(subs.length ? { substitutes: subs } : {}), ...(foodSubs.length ? { foodSubstitutes: foodSubs } : {}) };

		if (food || unit || referenced) {
			const f = foodName(food, qty) ?? referenced;
			return {
				section,
				quantity: disableAmount && !food ? null : qty,
				unit: unitName(unit, qty),
				food: f,
				note: note ? String(note) : null,
				originalText: original ?? pick(i, 'display') ?? null,
				...(referenced ? { refName: referenced, refSlug: (pick(i, 'referencedRecipe', 'referenced_recipe') as { slug?: string } | null)?.slug ?? null } : {}),
				...extra
			};
		}
		// Unparsed Mealie ingredient: the whole line lives in `note` (quantity is often a bogus 1).
		const line = String(note || pick(i, 'display') || original || '').trim();
		if (!line) return { section, note: '' };
		// More than 1 of something is an amount somebody entered beside the note ("2", "eggs"), unless the note repeats it.
		const amount = !disableAmount && qty && qty !== 1 ? Math.round(qty * 1000) / 1000 : null;
		if (amount && !/^[\d½¼¾⅓⅔⅛⅜⅝⅞]/.test(line)) {
			const whole = `${amount} ${line}`;
			return { ...parseIngredient(whole), quantity: amount, section, originalText: original ?? whole, ...extra };
		}
		const parsed = parseIngredient(line);
		// "2" beside "400 g cans tomatoes": two of them, so the note stays whole.
		if (amount && parsed.quantity !== amount) return { section, quantity: amount, unit: null, food: line, note: null, originalText: original ?? `${amount} × ${line}`, ...extra };
		return { ...parsed, section, originalText: original ?? line, ...extra };
	});
}

export function normalizeMealieSteps(list: O[], ingredients: O[] = []): Step[] {
	// Mealie links steps to ingredients by each ingredient's referenceId.
	const index = new Map<string, number>();
	(ingredients ?? []).forEach((i, n) => {
		const ref = pick(i, 'referenceId', 'reference_id');
		if (ref) index.set(normId(ref), n);
	});
	let section: string | null = null;
	const steps: Step[] = [];
	for (const s of list ?? []) {
		const title = pick(s, 'title');
		if (title) section = String(title);
		const text = String(pick(s, 'text') ?? '').trim();
		if (!text) continue;
		const secs = Number(pick(s, 'durationSeconds', 'duration_seconds', 'timerSeconds') ?? 0);
		const refs = ((pick(s, 'ingredientReferences', 'ingredient_references') ?? []) as O[])
			.map((r) => index.get(normId(pick(r, 'referenceId', 'reference_id'))))
			.filter((n): n is number => n !== undefined);
		steps.push({ section, text, timerSeconds: secs > 0 ? secs : findTimer(cleanText(text)), ...(refs.length ? { ingredients: [...new Set(refs)] } : {}) });
	}
	return steps;
}

const NUTRITION_KEYS: [keyof Nutrition, string, string][] = [
	['calories', 'calories', 'calories'],
	['protein', 'proteinContent', 'protein_content'],
	['fat', 'fatContent', 'fat_content'],
	['saturatedFat', 'saturatedFatContent', 'saturated_fat_content'],
	['carbohydrate', 'carbohydrateContent', 'carbohydrate_content'],
	['sugar', 'sugarContent', 'sugar_content'],
	['fiber', 'fiberContent', 'fiber_content'],
	['sodium', 'sodiumContent', 'sodium_content'],
	['cholesterol', 'cholesterolContent', 'cholesterol_content']
];

export function normalizeNutrition(n: O | null | undefined): Nutrition | null {
	if (!n) return null;
	const out: Nutrition = {};
	for (const [k, camel, snake] of NUTRITION_KEYS) {
		const v = pick(n, camel, snake);
		if (v != null && String(v).trim()) out[k] = String(v).trim();
	}
	return Object.keys(out).length ? out : null;
}

function minutes(o: O, secondsKeys: string[], ...textKeys: string[]): number | null {
	const secs = Number(pick(o, ...secondsKeys) ?? 0);
	if (secs > 0) return Math.round(secs / 60);
	return parseDuration(pick(o, ...textKeys));
}

/** A Mealie recipe object (API or snake_case dump) → our draft. */
export function normalizeMealieRecipe(r: O): RecipeDraft {
	const settings = pick(r, 'settings') ?? {};
	const disableAmount = !!pick(settings, 'disableAmount', 'disable_amount');
	const servingsQty = Number(pick(r, 'recipeServings', 'recipe_servings') ?? 0);
	const yieldQty = Number(pick(r, 'recipeYieldQuantity', 'recipe_yield_quantity') ?? 0);
	const yieldText = pick(r, 'recipeYield', 'recipe_yield');
	const fmtYield = yieldQty > 0 ? `${yieldQty}${yieldText ? ' ' + yieldText : ''}` : yieldText ? String(yieldText) : null;

	return {
		name: String(pick(r, 'name') ?? 'Untitled recipe'),
		description: String(pick(r, 'description') ?? ''),
		sourceUrl: pick(r, 'orgURL', 'orgUrl', 'org_url') ?? null,
		prepMinutes: minutes(r, ['prepTimeSeconds', 'prep_time_seconds'], 'prepTime', 'prep_time'),
		cookMinutes: minutes(r, ['performTimeSeconds', 'perform_time_seconds'], 'performTime', 'perform_time', 'cookTime', 'cook_time'),
		totalMinutes: minutes(r, ['totalTimeSeconds', 'total_time_seconds'], 'totalTime', 'total_time'),
		servings: servingsQty > 0 ? servingsQty : yieldQty > 0 && !yieldText ? yieldQty : parseServings(yieldText) ?? (yieldQty || null),
		yieldText: servingsQty > 0 || yieldText ? fmtYield : null,
		nutrition: normalizeNutrition(pick(r, 'nutrition')),
		ingredients: normalizeMealieIngredients(pick(r, 'recipeIngredient', 'recipe_ingredient') ?? [], disableAmount),
		steps: normalizeMealieSteps(pick(r, 'recipeInstructions', 'recipe_instructions') ?? [], pick(r, 'recipeIngredient', 'recipe_ingredient') ?? []),
		notes: (pick(r, 'notes') ?? []).map((n: O) => ({ title: String(n.title ?? ''), text: String(n.text ?? '') })),
		tags: (pick(r, 'tags') ?? []).map(nameOf).filter(Boolean),
		categories: (pick(r, 'recipeCategory', 'recipe_category') ?? []).map(nameOf).filter(Boolean),
		tools: (pick(r, 'tools') ?? []).map(nameOf).filter(Boolean),
		createdAt: pick(r, 'dateAdded', 'date_added', 'createdAt', 'created_at') ?? null,
		...mealieExtras(pick(r, 'extras')),
		...mealieSettings(settings)
	};
}

/** Mealie's extras: a {key: value} object from the API and exports, or api_extras rows ({key_name, value}) from a backup. */
function mealieExtras(v: unknown): { extras?: Record<string, string> } {
	const extras = cleanExtras(v);
	return Object.keys(extras).length ? { extras } : {};
}

/** Mealie's per-recipe switches, when it sent any that differ from ours. ("Public" stays off: share links are made here.) */
function mealieSettings(s: O): { settings?: RecipeSettings } {
	const flag = (...keys: string[]) => {
		const v = pick(s, ...keys);
		return v == null ? undefined : !!v;
	};
	const out: RecipeSettings = {
		locked: flag('locked'),
		disableAmounts: flag('disableAmount', 'disable_amount'),
		showAssets: flag('showAssets', 'show_assets'),
		landscapeView: flag('landscapeView', 'landscape_view'),
		disableComments: flag('disableComments', 'disable_comments')
	};
	// Only switches that are on are kept; the rest come from the household's defaults.
	const set = Object.fromEntries(Object.entries(out).filter(([, v]) => v === true));
	return Object.keys(set).length ? { settings: set } : {};
}

function mealOf(entryType: unknown): Meal {
	const t = String(entryType ?? 'dinner').toLowerCase();
	return (MEALS as readonly string[]).includes(t) ? (t as Meal) : 'dinner';
}

function journalFromTimeline(e: O) {
	const type = String(pick(e, 'eventType', 'event_type') ?? 'info');
	if (type === 'system') return null;
	return {
		kind: type === 'comment' ? ('comment' as const) : ('made' as const),
		subject: String(pick(e, 'subject') ?? ''),
		body: String(pick(e, 'eventMessage', 'message') ?? ''),
		at: pick(e, 'timestamp', 'createdAt', 'created_at') ?? null
	};
}

/* ───────────────────────────── 1. Live API ───────────────────────────── */

export interface MealieApiOptions {
	baseUrl: string;
	token: string;
	/** Let it be on this very machine */
	loopback?: boolean;
	/** Never on a home network, whatever the server's setting */
	publicOnly?: boolean;
	/** For tests; otherwise requests go through the outbound guard. */
	fetchImpl?: Get;
}
type Get = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;

/** fetch() through the outbound guard. Mealie often runs on the same machine, so localhost is allowed for admins; others reach only public addresses. */
const guarded = (loopback: boolean, publicOnly: boolean): Get => async (url, { headers }) => {
	const { status, body } = await download(url, { headers, timeoutMs: 60_000, maxBytes: 100 * 1024 * 1024, loopback, publicOnly });
	return new Response([204, 205, 304].includes(status) ? null : new Uint8Array(body), { status });
};

export async function mealieApi(opts: MealieApiOptions): Promise<ImportBundle> {
	const typed = opts.baseUrl.trim();
	const base = typed.slice(0, 2000).replace(/\/+$/, '').replace(/\/api$/, '');
	if (typed.length > 2000 || !/^https?:\/\//i.test(base)) throw new Error('Mealie URL must start with http:// or https://');
	// Either would turn the paths below into part of itself, and the request into one for any page there.
	if (/[?#]/.test(base)) throw new Error('Mealie URL must be the address of its front page');
	const f = opts.fetchImpl ?? guarded(!!opts.loopback, !!opts.publicOnly);
	const headers = { Authorization: `Bearer ${opts.token.trim()}`, Accept: 'application/json' };
	const warnings: string[] = [];

	/** All the lists are held at once: far more than any library, but not without end. */
	const room = { bytes: 500 * 1024 * 1024, items: 500_000 };

	async function getJson(path: string, held = false): Promise<any> {
		const res = await f(`${base}/api${path}`, { headers });
		if (res.status === 401 || res.status === 403) throw new Error('Mealie rejected the API token (401/403). Create one under Profile → API Tokens.');
		if (!res.ok) throw new Error(`Mealie ${path} answered ${res.status}`);
		// An address the server doesn't know gets Mealie's own web page, with a 200.
		const text = await res.text();
		if (held && (room.bytes -= text.length) < 0) throw new Error('That Mealie sends more than Ladlewell can take in');
		try {
			return JSON.parse(text);
		} catch {
			throw new Error(`Mealie ${path} didn’t answer with data`);
		}
	}

	/** Plans and lists belong to households since Mealie 2; before that, to groups. */
	async function ofHousehold<T>(read: (root: string) => Promise<T>): Promise<T> {
		try {
			return await read('/households');
		} catch (e) {
			return read('/groups').catch(() => {
				throw e;
			});
		}
	}

	async function paged(path: string): Promise<O[]> {
		const out: O[] = [];
		const sep = path.includes('?') ? '&' : '?';
		for (let page = 1; page < 10000; page++) {
			const data = await getJson(`${path}${sep}page=${page}&perPage=200`, true);
			const items = Array.isArray(data) ? data : (data.items ?? []);
			if ((room.items -= items.length) < 0) throw new Error('That Mealie sends more than Ladlewell can take in');
			for (const i of items) out.push(i);
			const totalPages = data.total_pages ?? data.totalPages ?? 1;
			if (Array.isArray(data) || page >= totalPages || items.length === 0) break;
		}
		return out;
	}

	async function optional<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
		try {
			return await fn();
		} catch (e) {
			warnings.push(`${label}: ${(e as Error).message}`);
			return fallback;
		}
	}

	// Fail fast with a clear message if URL/token are wrong.
	const about = await getJson('/app/about').catch(() => null);
	await getJson('/users/self');
	if (about?.version) warnings.push(`Connected to Mealie ${about.version}`);

	const summaries = await paged('/recipes?orderBy=created_at&orderDirection=asc');
	const ratings = await optional('Ratings', async () => {
		const d = await getJson('/users/self/ratings');
		return (d.ratings ?? []) as O[];
	}, []);
	const ratingBy = new Map(ratings.map((r) => [normId(r.recipeId ?? r.recipe_id), r]));
	const timeline = await optional('Timeline', () => paged('/recipes/timeline/events'), [] as O[]);
	const comments = await optional('Comments', () => paged('/comments'), [] as O[]);
	const journalBy = new Map<string, ImportedRecipe['journal']>();
	const pushJ = (rid: string, j: NonNullable<ImportedRecipe['journal']>[number] | null) => {
		if (!j) return;
		const k = normId(rid);
		const entries = journalBy.get(k);
		if (entries) entries.push(j);
		else journalBy.set(k, [j]);
	};
	for (const e of timeline) pushJ(e.recipeId ?? e.recipe_id, journalFromTimeline(e));
	for (const c of comments)
		pushJ(c.recipeId ?? c.recipe_id, { kind: 'comment', subject: c.user?.fullName ?? c.user?.username ?? '', body: String(c.text ?? ''), at: c.createdAt ?? c.created_at ?? null });

	async function* recipes(): AsyncGenerator<ImportItem> {
		for (const s of summaries) {
			let full: O;
			try {
				full = await getJson(`/recipes/${encodeURIComponent(s.slug)}`);
			} catch (e) {
				yield { failed: `${s.name}: ${(e as Error).message}` };
				continue;
			}
			const id = String(full.id ?? s.id);
			const mine = ratingBy.get(normId(id));
			yield {
				externalId: id,
				slug: full.slug,
				draft: normalizeMealieRecipe(full),
				image: full.image
					? async () => {
							const res = await f(`${base}/api/media/recipes/${id}/images/original.webp`, { headers }).catch(() => null);
							return res?.ok ? new Uint8Array(await res.arrayBuffer()) : null;
						}
					: null,
				rating: mine?.rating ?? null,
				favorite: !!(mine?.isFavorite ?? mine?.is_favorite),
				journal: journalBy.get(normId(id)) ?? []
			};
		}
	}

	return {
		source: 'mealie-api',
		recipes: recipes(),
		warnings,
		extras: async () => ({
			mealPlan: (await optional('Meal plans', () => ofHousehold((root) => paged(`${root}/mealplans`)), [] as O[])).map(
				(m): ImportedMealPlanEntry => ({
					date: String(m.date),
					meal: mealOf(m.entryType ?? m.entry_type),
					recipeExternalId: m.recipeId ?? m.recipe_id ?? null,
					title: String(m.title ?? ''),
					note: String(m.text ?? ''),
					scale: Number(m.recipeScale ?? m.recipe_scale ?? 1) || 1
				})
			),
			shoppingLists: await optional('Shopping lists', () => ofHousehold(async (root) => {
				const lists = await paged(`${root}/shopping/lists`);
				const out: ImportedShoppingList[] = [];
				for (const l of lists) {
					const full = await getJson(`${root}/shopping/lists/${l.id}`);
					out.push(shoppingFromMealie(full.name ?? l.name, full.listItems ?? full.list_items ?? []));
				}
				return out;
			}), []),
			pantry: (await optional('Pantry', () => paged('/households/pantry'), [] as O[])).map(pantryFromMealie)
		})
	};
}

function shoppingFromMealie(name: string, items: O[]): ImportedShoppingList {
	return {
		name: name || 'Shopping list',
		items: items
			.slice()
			.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
			.map((i) => {
				const qty = Number(i.quantity ?? 0) || null;
				const food = foodName(i.food, qty);
				const unit = unitName(i.unit, qty);
				const note = i.note ? String(i.note) : null;
				const isFood = food || unit;
				return {
					quantity: isFood ? qty : null,
					unit,
					food: food ?? (isFood ? null : note),
					note: isFood ? note : null,
					checked: !!i.checked,
					aisle: nameOf(i.label) ?? null
				};
			})
	};
}

function pantryFromMealie(p: O): ImportedPantryItem {
	const qty = p.quantity != null ? Number(p.quantity) : null;
	return {
		food: foodName(p.food, qty) ?? String(p.foodName ?? p.note ?? 'Unknown'),
		quantity: qty,
		unit: unitName(p.unit, qty),
		minimumQuantity: pick(p, 'minimumQuantity', 'minimum_quantity') ?? null,
		location: p.location ?? null,
		expiresOn: pick(p, 'expiresOn', 'expires_on') ?? null,
		note: p.note ?? null
	};
}

/* ──────────────────────── 2. Admin backup zip ──────────────────────── */

export function isMealieBackup(files: Files): boolean {
	return Object.keys(files).some((k) => k === 'database.json' || k.endsWith('/database.json'));
}

export function mealieBackup(files: Files, opts: { preferUserEmail?: string | null } = {}): ImportBundle {
	const dbKey = Object.keys(files).find((k) => k === 'database.json' || k.endsWith('/database.json'))!;
	const root = dbKey.slice(0, -'database.json'.length);
	const db: Record<string, O[]> = json(files[dbKey]);
	const T = (name: string): O[] => db[name] ?? [];
	const warnings: string[] = [];
	const ver = T('alembic_version')[0]?.version_num;
	if (ver) warnings.push(`Mealie backup schema ${ver}`);

	const byId = (rows: O[]) => new Map(rows.map((r) => [normId(r.id), r]));
	const groupBy = (rows: O[], key: string) => groupRows(rows, (r) => normId(r[key]));
	const units = byId(T('ingredient_units'));
	const foods = byId(T('ingredient_foods'));
	const labels = byId(T('multi_purpose_labels'));
	const ingredients = groupBy(T('recipes_ingredients'), 'recipe_id');
	const instructions = groupBy(T('recipe_instructions'), 'recipe_id');
	const notes = groupBy(T('notes'), 'recipe_id');
	const refLinks = groupBy(T('recipe_ingredient_ref_link'), 'instruction_id');
	const nutrition = new Map(T('recipe_nutrition').map((n) => [normId(n.recipe_id), n]));
	const settings = new Map(T('recipe_settings').map((n) => [normId(n.recipe_id), n]));
	const recipesById = byId(T('recipes'));
	// Mealie's own column is spelled "recipee_id".
	const apiExtras = groupBy(T('api_extras').map((x) => ({ ...x, recipe_id: x.recipee_id ?? x.recipe_id })), 'recipe_id');

	const terms = (table: string, join: string, col: string) => {
		const t = byId(T(table));
		const m = new Map<string, string[]>();
		for (const j of T(join)) {
			const name = t.get(normId(j[col]))?.name;
			if (!name) continue;
			const k = normId(j.recipe_id);
			const names = m.get(k);
			if (names) names.push(name);
			else m.set(k, [name]);
		}
		return m;
	};
	const tags = terms('tags', 'recipes_to_tags', 'tag_id');
	const cats = terms('categories', 'recipes_to_categories', 'category_id');
	const tools = terms('tools', 'recipes_to_tools', 'tool_id');

	// Whose ratings/favorites become yours: matching email, else the most active rater.
	const users = T('users');
	const ur = T('users_to_recipes');
	let userId: string | null = null;
	if (opts.preferUserEmail) {
		const u = users.find((u) => String(u.email ?? '').toLowerCase() === opts.preferUserEmail!.toLowerCase());
		if (u) userId = normId(u.id);
	}
	if (!userId && ur.length) {
		const counts = new Map<string, number>();
		for (const r of ur) counts.set(normId(r.user_id), (counts.get(normId(r.user_id)) ?? 0) + 1);
		userId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
	}
	if (userId) {
		const u = users.find((u) => normId(u.id) === userId);
		if (u) warnings.push(`Ratings & favorites taken from Mealie user ${u.email ?? u.username}`);
	}
	const mine = new Map(ur.filter((r) => normId(r.user_id) === userId).map((r) => [normId(r.recipe_id), r]));

	const journal = new Map<string, NonNullable<ImportedRecipe['journal']>>();
	const addJ = (rid: unknown, j: ReturnType<typeof journalFromTimeline>) => {
		if (!j) return;
		const k = normId(rid);
		const entries = journal.get(k);
		if (entries) entries.push(j);
		else journal.set(k, [j]);
	};
	for (const e of T('recipe_timeline_events')) addJ(e.recipe_id, journalFromTimeline(e));
	const usersById = byId(users);
	const userName = (id: unknown) => {
		const u = usersById.get(normId(id));
		return u?.full_name ?? u?.username ?? '';
	};
	for (const c of T('recipe_comments')) addJ(c.recipe_id, { kind: 'comment', subject: userName(c.user_id), body: String(c.text ?? ''), at: c.created_at ?? null });

	// Image index: data/recipes/<id>/images/original.*
	const imageIndex = new Map<string, string>();
	for (const k of Object.keys(files)) {
		const m = k.match(/recipes\/([0-9a-fA-F-]{32,36})\/images\/original\.(webp|jpe?g|png)$/);
		if (m && (!imageIndex.has(normId(m[1])) || k.endsWith('.webp'))) imageIndex.set(normId(m[1]), k);
	}
	void root;

	// The fork's substitutions: per ingredient line and per food, each a food and/or a note.
	const withSubFood = (x: O) => ({ ...x, substitute_food: x.substitute_food_id ? foods.get(normId(x.substitute_food_id)) : null });
	const lineSubs = groupBy(T('recipes_ingredients_substitutions'), 'ingredient_id');
	const foodSubs = groupBy(T('ingredient_foods_substitutions'), 'food_id');
	/** A food with what can stand in for it, made once: any number of ingredient lines name the same food. */
	const withSubs = new Map<string, O>();
	function foodOf(id: string): O | null {
		const food = foods.get(id);
		if (!food) return null;
		let made = withSubs.get(id);
		if (!made) {
			const subs = (foodSubs.get(id) ?? []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).slice(0, MAX_SUBSTITUTES);
			withSubs.set(id, (made = { ...food, substitutions: subs.map(withSubFood) }));
		}
		return made;
	}
	function hydrate(ing: O): O {
		return {
			...ing,
			unit: ing.unit_id ? units.get(normId(ing.unit_id)) : null,
			food: ing.food_id ? foodOf(normId(ing.food_id)) : null,
			substitutions: (lineSubs.get(normId(ing.id)) ?? []).map(withSubFood)
		};
	}

	function* recipes(): Generator<ImportedRecipe> {
		for (const r of recipesById.values()) {
			const k = normId(r.id);
			const sorted = (rows: O[] | undefined) => (rows ?? []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
			const draft = normalizeMealieRecipe({
				...r,
				settings: settings.get(k),
				nutrition: nutrition.get(k),
				recipe_ingredient: sorted(ingredients.get(k)).map(hydrate),
				recipe_instructions: sorted(instructions.get(k)).map((st) => ({ ...st, ingredient_references: refLinks.get(normId(st.id)) ?? [] })),
				notes: (notes.get(k) ?? []).slice().sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
				tags: tags.get(k) ?? [],
				recipe_category: cats.get(k) ?? [],
				tools: tools.get(k) ?? [],
				extras: apiExtras.get(k) ?? []
			});
			const imgKey = imageIndex.get(k);
			const m = mine.get(k);
			yield {
				externalId: String(r.id),
				slug: r.slug,
				draft,
				image: imgKey ? files[imgKey] : null,
				rating: m?.rating ?? null,
				favorite: !!m?.is_favorite,
				journal: journal.get(k) ?? []
			};
		}
	}

	return {
		source: 'mealie-backup',
		recipes: recipes(),
		warnings,
		extras: async () => {
			const listItems = groupBy(T('shopping_list_items'), 'shopping_list_id');
			return {
				mealPlan: T('group_meal_plans').map((m) => ({
					date: String(m.date).slice(0, 10),
					meal: mealOf(m.entry_type),
					recipeExternalId: m.recipe_id ?? null,
					title: String(m.title ?? ''),
					note: String(m.text ?? ''),
					scale: Number(m.recipe_scale ?? 1) || 1
				})),
				shoppingLists: T('shopping_lists').map((l) =>
					shoppingFromMealie(
						l.name,
						(listItems.get(normId(l.id)) ?? []).map((i) => ({
							...i,
							unit: i.unit_id ? units.get(normId(i.unit_id)) : null,
							food: i.food_id ? foods.get(normId(i.food_id)) : null,
							label: i.label_id ? labels.get(normId(i.label_id)) : null
						}))
					)
				),
				pantry: T('household_pantry_items').map((p) =>
					pantryFromMealie({ ...p, food: foods.get(normId(p.food_id)), unit: p.unit_id ? units.get(normId(p.unit_id)) : null })
				)
			};
		}
	};
}

/* ───────────────────── 3. Recipe export zip / JSON ───────────────────── */

export function looksLikeMealieRecipe(o: unknown): o is O {
	return !!o && typeof o === 'object' && 'name' in (o as O) &&
		('recipeIngredient' in (o as O) || 'recipe_ingredient' in (o as O) || 'recipeInstructions' in (o as O) || 'recipe_instructions' in (o as O)) &&
		!('@type' in (o as O)) && !('@context' in (o as O));
}

export function mealieExport(files: Files): ImportBundle {
	const jsonKeys = Object.keys(files).filter((k) => k.endsWith('.json'));
	function* recipes(): Generator<ImportedRecipe> {
		for (const k of jsonKeys) {
			let obj: O;
			try {
				obj = json(files[k]);
			} catch {
				continue;
			}
			if (!looksLikeMealieRecipe(obj)) continue;
			const dir = k.slice(0, k.lastIndexOf('/') + 1);
			const imgKey = ['images/original.webp', 'images/original.jpg', 'images/original.png'].map((p) => dir + p).find((p) => files[p]);
			yield {
				externalId: String(obj.id ?? obj.slug ?? k),
				slug: obj.slug,
				draft: normalizeMealieRecipe(obj),
				image: imgKey ? files[imgKey] : null,
				rating: obj.rating ?? null
			};
		}
	}
	return { source: 'mealie-export', recipes: recipes() };
}

export function mealieJson(data: unknown): ImportBundle {
	const list = (Array.isArray(data) ? data : [data]).filter(looksLikeMealieRecipe);
	return {
		source: 'mealie-json',
		recipes: list.map((obj) => ({ externalId: String(obj.id ?? obj.slug ?? obj.name), slug: obj.slug, draft: normalizeMealieRecipe(obj), rating: obj.rating ?? null }))
	};
}
