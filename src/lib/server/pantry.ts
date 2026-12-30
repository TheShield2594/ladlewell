import { all, get, run, tx, uid } from './db';
import { getRecipe } from './recipes';
import { recipeWhere } from './recipe-filter';
import { canonFood, canonUnit, foodKey, normalizeIngredient, physicalUnit, tidyAmount, unitFactor, unitKey } from './foods';
import { addListItem, haveFoods, listChanged } from './shopping';
import { keepRemoved, putBack } from './undo';
import { convertible, isoDate } from '$lib/format';
import { soonUntil } from '$lib/expiry';
import { parseIngredient } from '$lib/parse';

/** A row of a household's pantry. Food and unit are text, read through the food and unit records. */
export interface PantryItem {
	id: string;
	food: string;
	/** Null: not counted ("some") */
	quantity: number | null;
	unit: string | null;
	/** Restock below this */
	minimum_quantity: number | null;
	location: string | null;
	expires_on: string | null;
	note: string | null;
	updated_at: string;
}

export const pantryItems = (householdId: string) =>
	all<PantryItem>(
		"SELECT id, food, quantity, unit, minimum_quantity, location, expires_on, note, updated_at FROM pantry_items WHERE household_id = ? ORDER BY coalesce(location, 'zzz'), food COLLATE NOCASE",
		householdId
	);

/** An item as the API answers it. */
export const pantryJson = (i: PantryItem) => ({ id: i.id, food: i.food, quantity: i.quantity, unit: i.unit, minimumQuantity: i.minimum_quantity, location: i.location, expiresOn: i.expires_on, note: i.note });

export const pantryLocations = (householdId: string) =>
	all<{ l: string }>('SELECT DISTINCT location AS l FROM pantry_items WHERE household_id = ? AND location IS NOT NULL ORDER BY l', householdId).map((r) => r.l);

export type PantryFields = Partial<Pick<PantryItem, 'quantity' | 'unit' | 'minimum_quantity' | 'location' | 'expires_on' | 'note'>> & { food: string };

const blank = (v: string | null | undefined) => (v == null ? null : String(v).trim() || null);
const amount = (v: number | null | undefined) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Add a pantry row. Food and unit become their record's name, so "Tomatoes" and "tomato" are one food. */
export function addPantryItem(householdId: string, f: PantryFields): string {
	const id = uid();
	run('INSERT INTO pantry_items (id, food, quantity, unit, minimum_quantity, location, expires_on, note, household_id) VALUES (?,?,?,?,?,?,?,?,?)',
		id, canonFood(f.food.trim()), amount(f.quantity), canonUnit(blank(f.unit)), amount(f.minimum_quantity), blank(f.location), blank(f.expires_on), blank(f.note), householdId);
	return id;
}

/** Add what someone typed ("2 kg rice"); text that isn't an amount and a food is kept whole as the food. */
export function addPantryText(householdId: string, text: string, extra: Pick<PantryFields, 'location' | 'expires_on'> = {}): string | null {
	const t = text.trim();
	if (!t) return null;
	const p = normalizeIngredient(parseIngredient(t));
	return addPantryItem(householdId, { ...extra, food: p.food ?? t, quantity: p.food ? p.quantity : null, unit: p.food ? p.unit : null });
}

/** Replace a row's fields. False when it isn't the household's. */
export const updatePantryItem = (householdId: string, id: string, f: PantryFields) =>
	run("UPDATE pantry_items SET food = ?, quantity = ?, unit = ?, minimum_quantity = ?, location = ?, expires_on = ?, note = ?, updated_at = datetime('now') WHERE id = ? AND household_id = ?",
		f.food.trim(), amount(f.quantity), blank(f.unit), amount(f.minimum_quantity), blank(f.location), blank(f.expires_on), blank(f.note), id, householdId).changes > 0;

/** Use one of something (never below zero; uncounted rows stay as they are). */
export const useOne = (householdId: string, id: string) =>
	run('UPDATE pantry_items SET quantity = max(0, quantity - 1) WHERE id = ? AND household_id = ? AND quantity IS NOT NULL', id, householdId).changes > 0;

/** Take a row out of the pantry; it can be put back for a day. Returns its food, or null when it isn't the household's. */
export function removePantryItem(householdId: string, id: string): string | null {
	const item = get<{ food: string }>('SELECT food FROM pantry_items WHERE id = ? AND household_id = ?', id, householdId);
	if (!item) return null;
	tx(() => {
		keepRemoved('pantry_items', householdId, id);
		run('DELETE FROM pantry_items WHERE id = ?', id);
	});
	return item.food;
}

/** Undo removePantryItem. False when there is nothing to put back. */
export const restorePantryItem = (householdId: string, id: string) => tx(() => !!putBack('pantry_items', householdId, id));

/** Below its minimum, or out. */
const isLow = (p: Pick<PantryItem, 'quantity' | 'minimum_quantity'>) => p.quantity === 0 || (p.minimum_quantity != null && (p.quantity ?? 0) < p.minimum_quantity);

/**
 * Put an amount of a food in the pantry, in a row of the same food whose unit is the same or converts, if there is
 * one: a row that ran low first, as that's what the shopping was for. An empty row starts afresh, without the date
 * of what was used up. `pantry` is what the household has, by food, and is kept up to date.
 */
function stock(householdId: string, pantry: Map<string, PantryItem[]>, food: string, quantity: number | null, unit: string | null) {
	const same = pantry.get(foodKey(food)) ?? [];
	const rows = same.filter((p) => unitKey(p.unit) === unitKey(unit) || (quantity != null && unitFactor(unit, p.unit) != null))
		.sort((a, b) => Number(isLow(b)) - Number(isLow(a)) || Number(unitKey(b.unit) === unitKey(unit)) - Number(unitKey(a.unit) === unitKey(unit)));
	const have = rows[0];
	if (!have) {
		const id = uid();
		run('INSERT INTO pantry_items (id, food, quantity, unit, household_id) VALUES (?,?,?,?,?)', id, canonFood(food), quantity, canonUnit(unit), householdId);
		return void pantry.set(foodKey(food), [...same, get<PantryItem>('SELECT * FROM pantry_items WHERE id = ?', id)!]);
	}
	const more = quantity == null ? null : tidyAmount(quantity * unitFactor(unit, have.unit)!);
	const empty = have.quantity === 0;
	// Bought without an amount, an empty row has "some" again; one with stock keeps its count.
	have.quantity = empty ? more : have.quantity != null && more != null ? tidyAmount(have.quantity + more) : (have.quantity ?? more);
	if (empty) have.expires_on = null;
	run("UPDATE pantry_items SET quantity = ?, expires_on = ?, updated_at = datetime('now') WHERE id = ?", have.quantity, have.expires_on, have.id);
}

/** A list's checked items go into the pantry (merging with what's there), then leave the list. Returns how many were stocked. */
export function putAway(householdId: string, listId: string): number {
	let n = 0;
	const gone = tx(() => {
		const pantry = Map.groupBy(all<PantryItem>('SELECT * FROM pantry_items WHERE household_id = ? ORDER BY rowid', householdId), (p) => foodKey(p.food));
		for (const i of all<{ food: string | null; quantity: number | null; unit: string | null }>('SELECT food, quantity, unit FROM shopping_items WHERE list_id = ? AND checked = 1', listId)) {
			if (!i.food) continue;
			stock(householdId, pantry, i.food, i.quantity, i.unit);
			n++;
		}
		return Number(run('DELETE FROM shopping_items WHERE list_id = ? AND checked = 1', listId).changes);
	});
	listChanged(listId, gone);
	return n;
}

/** Put what's run low (below its minimum, or out) on a list, unless it's already there. Returns how many rows were low. */
export function restock(householdId: string, listId: string): number {
	const low = all<PantryItem>('SELECT * FROM pantry_items WHERE household_id = ?', householdId).filter(isLow);
	const listed = new Set(all<{ food: string }>('SELECT food FROM shopping_items WHERE list_id = ? AND checked = 0 AND food IS NOT NULL', listId).map((i) => foodKey(i.food)));
	let added = 0;
	tx(() => {
		for (const i of low) {
			if (listed.has(foodKey(i.food))) continue;
			listed.add(foodKey(i.food));
			const short = i.minimum_quantity != null ? tidyAmount(i.minimum_quantity - (i.quantity ?? 0)) : null;
			// Weights and volumes are bought as needed; of anything else (eggs, cans), at least one.
			const need = short == null || short <= 0 ? null : convertible(physicalUnit(i.unit)) ? short : Math.max(short, 1);
			addListItem(listId, { food: i.food, quantity: need, unit: i.unit });
			added++;
		}
	});
	listChanged(listId, added);
	return low.length;
}

export interface PantryUse {
	/** Index into the recipe's ingredients */
	index: number;
	food: string;
	/** What the recipe needs at this scale, in its own unit */
	need: number | null;
	needUnit: string | null;
	pantryId: string;
	pantryFood: string;
	/** What the pantry has (null: not counted) */
	have: number | null;
	haveUnit: string | null;
	/** Suggested amount to take off, in the pantry's unit. Null when it can't be worked out. */
	use: number | null;
}

type Item = { id: string; food: string; quantity: number | null; unit: string | null };

/**
 * Which of a recipe's ingredients the pantry covers, scaled. A food matches by name, plural or alias;
 * amounts convert between weights or between volumes, otherwise only matching units are counted.
 */
export function pantryUsage(recipeIdOrSlug: string, householdId: string, scale = 1): PantryUse[] {
	const r = getRecipe(recipeIdOrSlug);
	if (!r) return [];
	const items = all<Item>('SELECT id, food, quantity, unit FROM pantry_items WHERE household_id = ? AND (quantity IS NULL OR quantity > 0)', householdId);
	const byFood = new Map<string, Item[]>();
	for (const i of items) byFood.set(foodKey(i.food), [...(byFood.get(foodKey(i.food)) ?? []), i]);
	const out: PantryUse[] = [];
	r.ingredients.forEach((ing, index) => {
		if (!ing.food) return;
		const candidates = byFood.get(foodKey(ing.food));
		if (!candidates?.length) return;
		const need = ing.quantity ? ing.quantity * scale : null;
		const amount = (p: Item) => {
			const factor = need == null ? null : unitFactor(ing.unit, p.unit);
			return factor == null ? null : need! * factor;
		};
		// Prefer stock in the same unit, then one we can convert to, then any.
		const p = candidates.find((c) => unitKey(c.unit) === unitKey(ing.unit)) ?? candidates.find((c) => amount(c) != null) ?? candidates[0];
		const use = p.quantity == null ? null : amount(p);
		out.push({
			index, food: ing.food, need, needUnit: ing.unit ?? null, pantryId: p.id, pantryFood: p.food,
			have: p.quantity, haveUnit: p.unit, use: use == null ? null : tidyAmount(use)
		});
	});
	return out;
}

/** Take amounts off pantry items (never below zero). Returns how many items changed. */
export function usePantry(householdId: string, uses: { id: string; quantity: number }[]) {
	let n = 0;
	tx(() => {
		for (const u of uses) {
			const q = Number(u.quantity);
			if (!u.id || !Number.isFinite(q) || q <= 0) continue;
			n += Number(run("UPDATE pantry_items SET quantity = max(0, quantity - ?), updated_at = datetime('now') WHERE id = ? AND household_id = ? AND quantity IS NOT NULL",
				q, String(u.id), householdId).changes);
		}
	});
	return n;
}

/** The kitchen tools a household has, for the pantry's recipe finder. Until someone picks them, tools aren't considered. */
export type KitchenTools = { picked: boolean; owned: string[]; hideMissing: boolean };

export function kitchenTools(householdId: string): KitchenTools {
	try {
		const v = JSON.parse(get<{ t: string | null }>('SELECT kitchen_tools AS t FROM households WHERE id = ?', householdId)?.t ?? 'null');
		if (v) return { picked: true, owned: Array.isArray(v.owned) ? v.owned.map(String) : [], hideMissing: !!v.hideMissing };
	} catch {
		/* fall through */
	}
	return { picked: false, owned: [], hideMissing: false };
}

export function setKitchenTools(householdId: string, tools: Omit<KitchenTools, 'picked'>) {
	run('UPDATE households SET kitchen_tools = ? WHERE id = ?', JSON.stringify({ owned: tools.owned, hideMissing: tools.hideMissing }), householdId);
}

/* ---------- recipe ideas from what's in the kitchen ---------- */

/** Foods every kitchen is taken to have. */
const STAPLES = ['salt', 'pepper', 'water', 'oil', 'olive oil', 'black pepper', 'sugar', 'ice'];

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export interface RecipeIdea {
	slug: string;
	name: string;
	image: string | null;
	have: string[];
	missing: string[];
	missingTools: string[];
	/** Pantry foods it uses whose use-by date is soon, soonest first */
	useUp: { food: string; by: string }[];
}

/**
 * Recipes the household could make with what it has (plus `extra` foods someone typed): at least two of
 * their foods on hand and at most four missing. Recipes needing a tool they don't have come last, or not at all;
 * otherwise what uses up the food that expires soonest comes first.
 */
export function recipeIdeas(householdId: string, extra: string[], tools: KitchenTools, today = isoDate(new Date())): RecipeIdea[] {
	const have = new Set([...haveFoods(householdId), ...extra.slice(0, 100).map((f) => foodKey(f.slice(0, 100)))]);
	if (!have.size) return [];
	const singular = (s: string) => s.replace(/(oes|ies|es|s)$/, (m) => (m === 'ies' ? 'y' : m === 'oes' ? 'o' : ''));
	const same = (h: string, f: string) => h === f || f.includes(h) || h.includes(f);
	// Every food is compared with each of these, so there's an end to them; no kitchen has more.
	const haveList = [...have].slice(0, 1000).map(singular);
	// Food past its date isn't suggested as something to use up.
	const expiring = all<{ food: string; by: string }>(
		'SELECT food, min(expires_on) AS by FROM pantry_items WHERE household_id = ? AND (quantity IS NULL OR quantity > 0) AND expires_on BETWEEN ? AND ? GROUP BY food ORDER BY by, food LIMIT 200',
		householdId, today, soonUntil(today)
	).map((x) => ({ ...x, key: singular(foodKey(x.food)) }));
	const v = recipeWhere({ visibleTo: householdId });
	const rows = all<{ id: string; slug: string; name: string; image: string | null; food: string }>(
		`SELECT r.id, r.slug, r.name, r.image, i.food FROM recipes r JOIN recipe_ingredients i ON i.recipe_id = r.id WHERE i.food IS NOT NULL AND ${v.sql}`, ...v.params
	);
	const by = new Map<string, RecipeIdea>();
	/** What the pantry says of a food, worked out once however many recipes use it. */
	const known = new Map<string, { have: boolean; useUp: typeof expiring }>();
	const about = (food: string) => {
		let k = known.get(food);
		if (!k) {
			const f = singular(canonFood(food)!.toLowerCase());
			known.set(food, (k = { have: STAPLES.includes(f) || haveList.some((h) => same(h, f)), useUp: expiring.filter((x) => same(x.key, f)) }));
		}
		return k;
	};
	for (const r of rows) {
		const e = by.get(r.id) ?? { slug: r.slug, name: r.name, image: r.image, have: [], missing: [], missingTools: [], useUp: [] };
		const k = about(r.food);
		(k.have ? e.have : e.missing).push(r.food);
		for (const x of k.useUp) if (!e.useUp.some((u) => u.food === x.food)) e.useUp.push({ food: x.food, by: x.by });
		by.set(r.id, e);
	}
	if (tools.picked) {
		const owned = new Set(tools.owned);
		const needs = all<{ id: string; name: string; slug: string }>(
			"SELECT rt.recipe_id AS id, t.name, t.slug FROM recipe_terms rt JOIN terms t ON t.id = rt.term_id WHERE t.kind = 'tool'"
		);
		for (const n of needs) if (!owned.has(n.slug)) by.get(n.id)?.missingTools.push(n.name);
	}
	for (const r of by.values()) r.useUp.sort((a, b) => cmp(a.by, b.by));
	/** Sorts after every date. */
	const NEVER = '~';
	return [...by.values()]
		.filter((r) => r.have.length >= 2 && r.missing.length <= 4 && !(tools.hideMissing && r.missingTools.length))
		.sort((a, b) => a.missingTools.length - b.missingTools.length || cmp(a.useUp[0]?.by ?? NEVER, b.useUp[0]?.by ?? NEVER) || a.missing.length - b.missing.length || b.have.length - a.have.length)
		.slice(0, 24);
}
