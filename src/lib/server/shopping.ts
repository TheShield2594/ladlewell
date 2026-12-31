import { VISIBLE_TO } from './recipe-filter';
import { libraryVisible } from './households';
import type { Reach } from './households';
import { createHash } from 'node:crypto';
import { all, get, run, tx, uid } from './db';
import { jsonList } from './json';
import { getRecipe } from './recipes';
import { builtinAisle, foodKey, foodRecord, invalidate as invalidateFoods, metaFor, normalizeIngredient, tidyAmount, unitFactor, unitKey } from './foods';
import { parseIngredient } from '$lib/parse';
import { eachLine, type RecipeLine } from './sub-recipes';
import { setAisle } from './organize';
import { keepRemoved, putBack, takeKept } from './undo';
import { emit } from './webhooks';
import type { IngredientMeta, ListOp } from '$lib/types';

/** Shopping lists, the meal plan and the pantry belong to a household; recipes are shared by everyone on the server. */
export function lists(householdId: string) {
	return all<{ id: string; name: string; open: number; total: number }>(
		`SELECT l.id, l.name, sum(CASE WHEN i.checked = 0 AND i.id IS NOT NULL THEN 1 ELSE 0 END) AS open, count(i.id) AS total
		 FROM shopping_lists l LEFT JOIN shopping_items i ON i.list_id = l.id WHERE l.household_id = ? GROUP BY l.id ORDER BY l.created_at`,
		householdId
	);
}

/** The list if it belongs to this household, else null. */
export const ownList = (listId: string, householdId: string) =>
	get<{ id: string; name: string; createdAt: string }>('SELECT id, name, created_at AS createdAt FROM shopping_lists WHERE id = ? AND household_id = ?', listId, householdId) ?? null;

/** A list id from a form, checked against the household, or the household's first list (made if needed). */
export function ensureList(householdId: string, wanted?: string | null): string {
	if (wanted && ownList(wanted, householdId)) return wanted;
	const l = get<{ id: string }>('SELECT id FROM shopping_lists WHERE household_id = ? ORDER BY created_at LIMIT 1', householdId);
	if (l) return l.id;
	return createList(householdId, 'Groceries');
}

export function createList(householdId: string, name: string, id: string = uid()): string {
	run('INSERT INTO shopping_lists (id, name, household_id) VALUES (?, ?, ?)', id, name, householdId);
	return id;
}

/** Delete one of the household's lists; its items go by foreign key. */
export function deleteList(listId: string, householdId: string) {
	run('DELETE FROM shopping_lists WHERE id = ? AND household_id = ?', listId, householdId);
}

/** Tell the household's webhooks that a list changed: once for what someone did, however many rows it touched. */
export function listChanged(listId: string, changes: number) {
	const hid = householdOfList(listId);
	if (hid && changes > 0) emit('shopping.updated', { list: listId, changes }, hid);
}

const AISLES: [RegExp, string][] = [
	[/\b(apple|banana|lemon|lime|orange|berr|grape|onion|garlic|shallot|potato|tomato|lettuce|spinach|kale|carrot|celery|pepper|chil[ie]|herb|basil|parsley|cilantro|coriander|mint|rosemary|thyme|ginger|avocado|cucumber|zucchini|courgette|mushroom|leek|cabbage|broccoli|cauliflower|asparagus|squash|pumpkin|scallion|spring onion|fruit|vegetable)/i, 'Produce'],
	[/\b(beef|pork|lamb|chicken|turkey|duck|bacon|sausage|mince|steak|filet|fillet|ham|salmon|tuna|cod|fish|shrimp|prawn|scallop)/i, 'Meat & fish'],
	[/\b(milk|cream|butter|cheese|yogh?urt|egg|parmesan|mozzarella|feta|ricotta|crème|creme)/i, 'Dairy & eggs'],
	[/\b(bread|bun|roll|tortilla|pita|baguette|brioche)/i, 'Bakery'],
	[/\b(flour|sugar|baking|yeast|vanilla|cocoa|chocolate|oat|rice|pasta|noodle|spaghetti|quinoa|lentil|bean|chickpea|stock|broth|can|tin|oil|vinegar|soy|sauce|honey|syrup|mustard|ketchup|mayo|salt|spice|cumin|paprika|cinnamon|nutmeg|oregano|pepper flakes|nuts?|almond|walnut|peanut|seed)/i, 'Pantry'],
	[/\b(frozen|ice cream|peas)/i, 'Frozen']
];
/** Your own aisle choices (a food's label, set on a list item or in Organize) win over the built-in guesses. */
export function guessAisle(food: string | null): string | null {
	if (!food) return null;
	const own = foodRecord(food)?.label;
	if (own) return own;
	const guess = AISLES.find(([re]) => re.test(food))?.[1];
	return guess ? builtinAisle(guess) : null;
}

/** Foods the household has: pantry stock, plus foods marked as always on hand. As food keys. */
export function haveFoods(householdId: string): Set<string> {
	return new Set([
		...all<{ food: string }>('SELECT food FROM pantry_items WHERE (quantity IS NULL OR quantity > 0) AND household_id = ?', householdId).map((p) => foodKey(p.food)),
		...all<{ name: string }>('SELECT name FROM foods WHERE on_hand = 1').map((f) => foodKey(f.name))
	]);
}

/** Says how much of an amount is still to buy: null for "some, amount unknown", 0 when the pantry covers it. */
type StillNeeded = (food: string, quantity: number | null, unit: string | null) => number | null;

/**
 * What the household has, handed out line by line so two recipes don't both count on the same flour. Where amounts
 * can't be compared (stock that isn't counted, cups of something kept in grams, a food always on hand), having the
 * food at all counts as having enough.
 */
function pantryStock(householdId: string): StillNeeded {
	const have = haveFoods(householdId);
	const rows = new Map<string, { quantity: number | null; unit: string | null }[]>();
	for (const p of all<{ food: string; quantity: number | null; unit: string | null }>('SELECT food, quantity, unit FROM pantry_items WHERE (quantity IS NULL OR quantity > 0) AND household_id = ?', householdId))
		rows.set(foodKey(p.food), [...(rows.get(foodKey(p.food)) ?? []), p]);
	return (food, quantity, unit) => {
		if (!have.has(foodKey(food))) return quantity;
		const stock = rows.get(foodKey(food)) ?? [];
		if (quantity == null || foodRecord(food)?.onHand || stock.some((p) => p.quantity == null || unitFactor(p.unit, unit) == null)) return 0;
		let left = quantity;
		for (const p of stock) {
			const factor = unitFactor(p.unit, unit)!;
			const use = Math.min(left, p.quantity! * factor);
			p.quantity! -= use / factor;
			left -= use;
		}
		// Less than a thousandth of what's needed is rounding between units, not something to shop for.
		return left > quantity / 1000 ? tidyAmount(left) : 0;
	};
}

export interface ListOptions {
	skipPantry?: boolean;
	/** Ids of sub-recipes to buy rather than make. */
	readyMade?: Iterable<string>;
}

/**
 * Put recipes on a list, each at its scale, and tell the household's webhooks. With `skipPantry`, only what the
 * pantry doesn't cover. A line that uses another recipe brings that recipe's ingredients, unless it's one of the
 * `readyMade` ones: those go on as one item to buy. Returns how many ingredients went on, from how many recipes (one in the trash isn't added).
 */
export function addRecipesToList(listId: string, recipes: { id: string; scale: number }[], opts: ListOptions = {}) {
	const hid = householdOfList(listId);
	const needed = opts.skipPantry && hid ? pantryStock(hid) : undefined;
	const readyMade = new Set(opts.readyMade);
	const added = tx(() => {
		// Once, before the first: a recipe the pantry covers has no rows yet when it's added a second time.
		pruneRecipeRefs(listId);
		return recipes.map((r) => addRecipe(listId, r.id, r.scale, hid ?? null, readyMade, needed)).filter((n) => n !== null);
	});
	const items = added.reduce((a, b) => a + b, 0);
	listChanged(listId, items);
	return { items, recipes: added.length };
}

export const addRecipeToList = (listId: string, recipeId: string, scale = 1, opts: ListOptions = {}) =>
	addRecipesToList(listId, [{ id: recipeId, scale }], opts).items;

/**
 * Add a recipe's ingredients to a list, merging rows of the same food whose units are the same (plurals and aliases
 * count as the same) or convert into each other. The list remembers the recipe, its scale and how much of each row
 * it added, so the recipe can be taken back off. Null when there's no such recipe.
 */
function addRecipe(listId: string, recipeId: string, scale: number, householdId: string | null, readyMade: ReadonlySet<string>, needed: StillNeeded = (_food, quantity) => quantity): number | null {
	const r = getRecipe(recipeId);
	if (!r || !libraryVisible(r.householdId, householdId)) return null;
	let added = 0;
	tx(() => {
		let pos = (get<{ p: number }>('SELECT coalesce(max(position), 0) AS p FROM shopping_items WHERE list_id = ?', listId)?.p ?? 0) + 1;
		const open = all<{ id: string; food: string | null; unit: string | null; quantity: number | null }>(
			'SELECT id, food, unit, quantity FROM shopping_items WHERE list_id = ? AND checked = 0', listId
		);
		const byFood = Map.groupBy(open.filter((o) => o.food), (o) => foodKey(o.food));
		const contributed = (itemId: string, qty: number | null) =>
			run('INSERT INTO shopping_item_sources (item_id, recipe_id, quantity) VALUES (?,?,?) ON CONFLICT(item_id, recipe_id) DO UPDATE SET quantity = CASE WHEN excluded.quantity IS NULL THEN quantity ELSE coalesce(quantity, 0) + excluded.quantity END',
				itemId, r.id, qty);
		const addLine = (i: RecipeLine, scale: number) => {
			const food = i.food?.trim() || null;
			const text = food ?? (i.note || i.originalText || '').trim();
			if (!text) return;
			const wanted = i.quantity ? i.quantity * scale : null;
			const qty = food ? needed(food, wanted, i.unit ?? null) : wanted;
			if (qty === 0) return;
			if (food) {
				const rows = byFood.get(foodKey(food)) ?? [];
				const same = rows.find((o) => unitKey(o.unit) === unitKey(i.unit)) ?? rows.find((o) => o.quantity != null && qty != null && unitFactor(i.unit, o.unit) != null);
				if (same) {
					let more = qty == null ? null : qty * unitFactor(i.unit, same.unit)!;
					// The larger amount's unit reads best: 500 g and 1 kg are 1.5 kg, a teaspoon more milk stays in litres.
					if (more != null && same.quantity != null && more > same.quantity && unitKey(same.unit) !== unitKey(i.unit)) {
						reconcileSources(same.id, same, { food: same.food, unit: i.unit ?? null });
						same.quantity *= unitFactor(same.unit, i.unit)!;
						same.unit = i.unit ?? null;
						more = qty;
					}
					same.quantity = same.quantity != null && more != null ? same.quantity + more : (same.quantity ?? more);
					run('UPDATE shopping_items SET quantity = ?, unit = ? WHERE id = ?', same.quantity, same.unit, same.id);
					contributed(same.id, more);
					added++;
					return;
				}
			}
			const id = uid();
			run('INSERT INTO shopping_items (id, list_id, position, quantity, unit, food, note, aisle, recipe_id, from_recipe) VALUES (?,?,?,?,?,?,?,?,?,1)',
				id, listId, pos++, food ? qty : null, food ? i.unit : null, text, food ? i.note : null, guessAisle(text), r.id);
			contributed(id, food ? qty : null);
			if (food) byFood.set(foodKey(food), [...(byFood.get(foodKey(food)) ?? []), { id, food, unit: i.unit ?? null, quantity: qty }]);
			added++;
		};
		eachLine(r.id, householdId, scale, addLine, (l, scale) => {
			if (readyMade.has(l.sub!.id)) return null;
			// Pesto in the pantry is pesto that needn't be made; half of what's needed leaves half to make.
			const wanted = l.quantity ? l.quantity * scale : null;
			const left = l.food?.trim() ? needed(l.food.trim(), wanted, l.unit) : wanted;
			return left === 0 ? 0 : wanted && left ? left / wanted : 1;
		});
		run('INSERT INTO shopping_list_recipes (list_id, recipe_id, scale) VALUES (?,?,?) ON CONFLICT(list_id, recipe_id) DO UPDATE SET scale = scale + excluded.scale',
			listId, r.id, scale);
	});
	return added;
}

/** Forget recipes none of whose items are left on the list (deleted, cleared or put away). Undoing a delete can bring one back. */
function pruneRecipeRefs(listId: string) {
	const gone = all<{ id: number }>(`SELECT l.id FROM shopping_list_recipes l WHERE l.list_id = ? AND NOT EXISTS (
		SELECT 1 FROM shopping_item_sources s JOIN shopping_items i ON i.id = s.item_id WHERE i.list_id = l.list_id AND s.recipe_id = l.recipe_id)`, listId);
	const hid = gone.length ? householdOfList(listId) : null;
	if (!hid) return;
	tx(() => {
		for (const { id } of gone) {
			keepRemoved('shopping_list_recipes', hid, String(id));
			run('DELETE FROM shopping_list_recipes WHERE id = ?', id);
		}
	});
}

/** The recipes added to a list, in the order they were added, with their scale. */
export function listRecipeRefs(listId: string) {
	pruneRecipeRefs(listId);
	return all<{ id: string; slug: string; name: string; image: string | null; scale: number }>(
		`SELECT r.id, r.slug, r.name, r.image, l.scale FROM shopping_list_recipes l JOIN shopping_lists s ON s.id = l.list_id JOIN recipes r ON r.id = l.recipe_id AND ${VISIBLE_TO('s.household_id')} WHERE l.list_id = ? AND r.deleted_at IS NULL ORDER BY l.id`,
		listId
	);
}

/**
 * Take a recipe back off a list: each row it added loses just the amount it added. A row a recipe made
 * goes once no other recipe needs it and nothing is left of it; a row you added yourself always stays.
 */
export function removeRecipeFromList(listId: string, recipeId: string) {
	let changed = 0;
	tx(() => {
		const rows = all<{ id: string; quantity: number | null; added: number | null; others: number; recipe_id: string | null; from_recipe: number }>(
			`SELECT i.id, i.quantity, s.quantity AS added, i.recipe_id, i.from_recipe,
			   (SELECT count(*) FROM shopping_item_sources o WHERE o.item_id = i.id AND o.recipe_id != s.recipe_id) AS others
			 FROM shopping_item_sources s JOIN shopping_items i ON i.id = s.item_id WHERE i.list_id = ? AND s.recipe_id = ?`,
			listId, recipeId
		);
		for (const row of rows) {
			// What's left once this recipe's share is gone. Unknown shares leave the amount as it is.
			const left = row.quantity != null && row.added != null ? row.quantity - row.added : row.quantity;
			const nothingLeft = left == null || left <= 1e-9;
			if (row.from_recipe && row.others === 0 && (nothingLeft || row.added == null)) run('DELETE FROM shopping_items WHERE id = ?', row.id);
			else {
				const other = get<{ recipe_id: string }>('SELECT recipe_id FROM shopping_item_sources WHERE item_id = ? AND recipe_id != ? LIMIT 1', row.id, recipeId);
				run('UPDATE shopping_items SET quantity = ?, recipe_id = ? WHERE id = ?',
					nothingLeft ? null : left, row.recipe_id === recipeId ? (other?.recipe_id ?? null) : row.recipe_id, row.id);
				run('DELETE FROM shopping_item_sources WHERE item_id = ? AND recipe_id = ?', row.id, recipeId);
			}
			changed++;
		}
		run('DELETE FROM shopping_list_recipes WHERE list_id = ? AND recipe_id = ?', listId, recipeId);
	});
	return changed;
}

/**
 * Keep what each recipe added in step with an edit to a row: amounts follow a change of unit when the
 * two convert, and a row that becomes another food (or an unconvertible unit) stops belonging to its recipes.
 */
export function reconcileSources(itemId: string, before: { food: string | null; unit: string | null }, after: { food: string | null; unit: string | null }) {
	if (foodKey(before.food) !== foodKey(after.food)) {
		run('DELETE FROM shopping_item_sources WHERE item_id = ?', itemId);
		run('UPDATE shopping_items SET from_recipe = 0 WHERE id = ?', itemId);
		return;
	}
	const factor = unitFactor(before.unit, after.unit);
	if (factor === 1) return;
	if (factor == null) {
		run('DELETE FROM shopping_item_sources WHERE item_id = ?', itemId);
		run('UPDATE shopping_items SET from_recipe = 0 WHERE id = ?', itemId);
	} else run('UPDATE shopping_item_sources SET quantity = quantity * ? WHERE item_id = ? AND quantity IS NOT NULL', factor, itemId);
}

/** A list's store order: aisle names, first to last. */
export function labelOrder(listId: string): string[] {
	return jsonList(get<{ o: string }>('SELECT label_order AS o FROM shopping_lists WHERE id = ?', listId)?.o);
}

/** Set a list's store order. False when that's what it was. */
export function setLabelOrder(listId: string, order: string[]): boolean {
	const clean = [...new Set(order.map((s) => String(s).trim()).filter(Boolean))].slice(0, 200);
	if (JSON.stringify(clean) === JSON.stringify(labelOrder(listId))) return false;
	run('UPDATE shopping_lists SET label_order = ? WHERE id = ?', JSON.stringify(clean), listId);
	return true;
}

/* ---------- items ---------- */

/** A row on a list, with the recipe that put it there (if any) and its food and unit records' display details. */
export interface ListItem {
	id: string;
	list_id: string;
	position: number;
	checked: number;
	quantity: number | null;
	unit: string | null;
	food: string | null;
	note: string | null;
	aisle: string | null;
	recipe_id: string | null;
	from_recipe: number;
	recipe_name: string | null;
	recipe_slug: string | null;
	meta?: IngredientMeta;
}

/** A list's items: open ones first, by aisle, then in the order they were put on. */
export const listItems = (listId: string): ListItem[] =>
	all<ListItem>(
		`SELECT i.*, r.name AS recipe_name, r.slug AS recipe_slug FROM shopping_items i JOIN shopping_lists s ON s.id = i.list_id
		 LEFT JOIN recipes r ON r.id = i.recipe_id AND r.deleted_at IS NULL AND ${VISIBLE_TO('s.household_id')}
		 WHERE i.list_id = ? ORDER BY i.checked, coalesce(i.aisle, 'zzz'), i.position`, listId
	).map((i) => ({ ...i, meta: metaFor(i.food, i.unit) }));

/** Changes whenever anything a list shows does, so a page can ask cheaply whether someone else has changed it. */
export function listVersion(listId: string): string {
	const seen = [
		get('SELECT name, label_order FROM shopping_lists WHERE id = ?', listId),
		all(`SELECT i.id, i.position, i.checked, i.quantity, i.unit, i.food, i.note, i.aisle, r.name, r.slug FROM shopping_items i
			JOIN shopping_lists s ON s.id = i.list_id LEFT JOIN recipes r ON r.id = i.recipe_id AND r.deleted_at IS NULL AND ${VISIBLE_TO('s.household_id')} WHERE i.list_id = ? ORDER BY i.id`, listId),
		all(`SELECT r.name, r.slug, r.image, l.scale FROM shopping_list_recipes l JOIN shopping_lists s ON s.id = l.list_id JOIN recipes r ON r.id = l.recipe_id AND ${VISIBLE_TO('s.household_id')}
			WHERE l.list_id = ? AND r.deleted_at IS NULL ORDER BY r.id`, listId)
	];
	return createHash('sha256').update(JSON.stringify(seen)).digest('base64url').slice(0, 16);
}

/** Put something on a list, at the end, in the aisle it's guessed to be in. `id` lets an offline client name it. */
export function addListItem(listId: string, item: { food: string; quantity?: number | null; unit?: string | null; note?: string | null }, id: string = uid()): string {
	const pos = get<{ p: number }>('SELECT coalesce(max(position), 0) + 1 AS p FROM shopping_items WHERE list_id = ?', listId)?.p ?? 1;
	run('INSERT INTO shopping_items (id, list_id, position, quantity, unit, food, note, aisle) VALUES (?,?,?,?,?,?,?,?)',
		id, listId, pos, item.quantity ?? null, item.unit ?? null, item.food, item.note ?? null, guessAisle(item.food));
	return id;
}

/** What someone typed for a list row: an amount, unit and food when it reads as one, otherwise the text as the food. */
function readItemText(text: string) {
	const p = normalizeIngredient(parseIngredient(text));
	const food = p.food ?? p.note ?? text.trim();
	return { food, quantity: p.food ? (p.quantity ?? null) : null, unit: p.food ? (p.unit ?? null) : null, note: p.food ? (p.note ?? null) : null };
}

/**
 * Apply a batch of item changes in order. Without `remember` (the manage permission, as on the Organize page), an
 * aisle to remember only moves the item: a food's aisle is the same for everyone on the server. It moves that food on
 * other lists within `reach`. Returns how many were applied (a replayed add is skipped), and the items
 * whose delete can't be undone any more.
 */
export function applyListOps(listId: string, ops: ListOp[], may: { remember: boolean; reach?: Reach }): { applied: number; gone: string[] } {
	let applied = 0;
	const gone: string[] = [];
	try {
		tx(() => {
			for (const o of ops) {
				if (applyOp(listId, o, may.remember, may.reach)) applied++;
				// Sent twice, the first one brought it back: then it's there.
				else if (o.op === 'restore' && !get('SELECT 1 FROM shopping_items WHERE id = ? AND list_id = ?', o.id, listId)) gone.push(o.id);
			}
		});
	} catch (e) {
		// A remembered aisle may already be in the food cache; the rollback undid it in the database.
		invalidateFoods();
		throw e;
	}
	return { applied, gone };
}

const householdOfList = (listId: string) => get<{ h: string }>('SELECT household_id AS h FROM shopping_lists WHERE id = ?', listId)?.h;

/** What a recipe put into a row, and how the list had that recipe: which row of shopping_list_recipes, and its scale. */
type Source = { recipe_id: string; quantity: number | null; ref?: number | null; scale: number | null };

/** Take a row off a list; it can be put back for a day, still belonging to the recipes that added it. */
function removeItem(listId: string, id: string): boolean {
	const hid = householdOfList(listId);
	if (!hid || !get('SELECT 1 FROM shopping_items WHERE id = ? AND list_id = ?', id, listId)) return false;
	keepRemoved('shopping_items', hid, id, all<Source>(
		'SELECT s.recipe_id, s.quantity, l.id AS ref, l.scale FROM shopping_item_sources s LEFT JOIN shopping_list_recipes l ON l.recipe_id = s.recipe_id AND l.list_id = ? WHERE s.item_id = ?', listId, id
	));
	return run('DELETE FROM shopping_items WHERE id = ?', id).changes > 0;
}

/**
 * Bring back the recipe a restored item came from, if the list has forgotten it: in its old place, or added to the
 * same recipe put on the list since. What was kept is used up, so the recipe's other items don't add its scale again.
 */
function restoreRecipeRef(listId: string, hid: string, s: Source) {
	if (s.scale == null) return;
	const kept = s.ref == null ? null : takeKept<{ scale: number }>('shopping_list_recipes', hid, String(s.ref));
	const there = get<{ id: number }>('SELECT id FROM shopping_list_recipes WHERE list_id = ? AND recipe_id = ?', listId, s.recipe_id);
	if (!there) run('INSERT INTO shopping_list_recipes (id, list_id, recipe_id, scale) VALUES (?,?,?,?)', s.ref, listId, s.recipe_id, kept?.scale ?? s.scale);
	else if (kept) run('UPDATE shopping_list_recipes SET scale = scale + ? WHERE id = ?', kept.scale, there.id);
}

/** Undo removeItem. The list forgets a recipe once its last row goes, so that comes back too. */
function restoreItem(listId: string, id: string): boolean {
	const hid = householdOfList(listId);
	if (!hid) return false;
	// Before the item is back: a recipe whose items are all gone is forgotten first, and its scale kept.
	pruneRecipeRefs(listId);
	const back = putBack<Source[]>('shopping_items', hid, id, (row) => row.list_id === listId);
	if (!back) return false;
	for (const s of back.also) {
		if (!get('SELECT 1 FROM recipes WHERE id = ?', s.recipe_id)) continue;
		run('INSERT INTO shopping_item_sources (item_id, recipe_id, quantity) VALUES (?,?,?)', id, s.recipe_id, s.quantity);
		restoreRecipeRef(listId, hid, s);
	}
	return true;
}

function applyOp(listId: string, o: ListOp, mayRemember: boolean, reach?: Reach): boolean {
	switch (o.op) {
		case 'add': {
			const item = readItemText(o.text);
			if (!item.food || get('SELECT 1 FROM shopping_items WHERE id = ?', o.id)) return false; // empty, or replayed
			addListItem(listId, item, o.id);
			return true;
		}
		case 'edit': {
			const item = readItemText(o.text);
			const before = get<{ food: string | null; unit: string | null }>('SELECT food, unit FROM shopping_items WHERE id = ? AND list_id = ?', o.id, listId);
			if (!item.food || !before) return false;
			run('UPDATE shopping_items SET quantity = ?, unit = ?, food = ?, note = ? WHERE id = ? AND list_id = ?', item.quantity, item.unit, item.food, item.note, o.id, listId);
			reconcileSources(o.id, before, item);
			return true;
		}
		case 'check':
			return run('UPDATE shopping_items SET checked = ? WHERE id = ? AND list_id = ?', o.checked, o.id, listId).changes > 0;
		case 'delete':
			return removeItem(listId, o.id);
		case 'restore':
			return restoreItem(listId, o.id);
		case 'aisle': {
			const aisle = o.aisle?.trim() || null;
			const item = get<{ food: string | null }>('SELECT food FROM shopping_items WHERE id = ? AND list_id = ?', o.id, listId);
			if (o.remember && mayRemember && item?.food) setAisle(item.food, aisle ?? '', reach);
			return run('UPDATE shopping_items SET aisle = ? WHERE id = ? AND list_id = ?', aisle, o.id, listId).changes > 0;
		}
		case 'removeRecipe':
			removeRecipeFromList(listId, String(o.recipeId));
			return true;
		case 'order':
			o.ids.slice(0, 1000).forEach((id, n) => run('UPDATE shopping_items SET position = ? WHERE id = ? AND list_id = ?', n, id, listId));
			return true;
		default:
			return false;
	}
}

/** False when nothing changed: no name, or the one it has. */
export const renameList = (listId: string, name: string) =>
	!!name.trim() && run('UPDATE shopping_lists SET name = ? WHERE id = ? AND name != ?', name.trim(), listId, name.trim()).changes > 0;
export const uncheckAll = (listId: string) => run('UPDATE shopping_items SET checked = 0 WHERE list_id = ? AND checked = 1', listId).changes;
