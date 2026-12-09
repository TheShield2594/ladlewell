import { all, get, run, tx, uid } from './db';
import { getRecipe } from './recipes';
import { builtinAisle, foodKey, foodRecord, physicalUnit, unitKey } from './foods';
import { convertTo } from '$lib/format';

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
	get<{ id: string; name: string }>('SELECT id, name FROM shopping_lists WHERE id = ? AND household_id = ?', listId, householdId) ?? null;

/** A list id from a form, checked against the household, or the household's first list (made if needed). */
export function ensureList(householdId: string, wanted?: string | null): string {
	if (wanted && ownList(wanted, householdId)) return wanted;
	const l = get<{ id: string }>('SELECT id FROM shopping_lists WHERE household_id = ? ORDER BY created_at LIMIT 1', householdId);
	if (l) return l.id;
	const id = uid();
	run('INSERT INTO shopping_lists (id, name, household_id) VALUES (?, ?, ?)', id, 'Groceries', householdId);
	return id;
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

/**
 * Add a recipe's ingredients to a list, merging rows with the same food + unit (plurals and aliases count
 * as the same). Skips what the pantry says you have. The list remembers the recipe, its scale and how much
 * of each row it added, so the recipe can be taken back off.
 */
export function addRecipeToList(listId: string, recipeId: string, scale = 1, opts: { skipPantry?: boolean } = {}) {
	const r = getRecipe(recipeId);
	if (!r) return 0;
	const hid = get<{ h: string }>('SELECT household_id AS h FROM shopping_lists WHERE id = ?', listId)?.h;
	const pantry = opts.skipPantry && hid ? haveFoods(hid) : new Set<string>();
	let added = 0;
	tx(() => {
		pruneRecipeRefs(listId);
		let pos = (get<{ p: number }>('SELECT coalesce(max(position), 0) AS p FROM shopping_items WHERE list_id = ?', listId)?.p ?? 0) + 1;
		const open = all<{ id: string; food: string | null; unit: string | null; quantity: number | null }>(
			'SELECT id, food, unit, quantity FROM shopping_items WHERE list_id = ? AND checked = 0', listId
		);
		const contributed = (itemId: string, qty: number | null) =>
			run('INSERT INTO shopping_item_sources (item_id, recipe_id, quantity) VALUES (?,?,?) ON CONFLICT(item_id, recipe_id) DO UPDATE SET quantity = CASE WHEN excluded.quantity IS NULL THEN quantity ELSE coalesce(quantity, 0) + excluded.quantity END',
				itemId, r.id, qty);
		for (const i of r.ingredients) {
			const food = i.food?.trim() || null;
			const text = food ?? (i.note || i.originalText || '').trim();
			if (!text) continue;
			if (food && pantry.has(foodKey(food))) continue;
			const qty = i.quantity ? i.quantity * scale : null;
			if (food) {
				const same = open.find((o) => o.food && foodKey(o.food) === foodKey(food) && unitKey(o.unit) === unitKey(i.unit));
				if (same) {
					same.quantity = same.quantity != null && qty != null ? same.quantity + qty : (same.quantity ?? qty);
					run('UPDATE shopping_items SET quantity = ? WHERE id = ?', same.quantity, same.id);
					contributed(same.id, qty);
					added++;
					continue;
				}
			}
			const id = uid();
			run('INSERT INTO shopping_items (id, list_id, position, quantity, unit, food, note, aisle, recipe_id, from_recipe) VALUES (?,?,?,?,?,?,?,?,?,1)',
				id, listId, pos++, food ? qty : null, food ? i.unit : null, text, food ? i.note : null, guessAisle(text), r.id);
			contributed(id, food ? qty : null);
			if (food) open.push({ id, food, unit: i.unit ?? null, quantity: qty });
			added++;
		}
		run('INSERT INTO shopping_list_recipes (list_id, recipe_id, scale) VALUES (?,?,?) ON CONFLICT(list_id, recipe_id) DO UPDATE SET scale = scale + excluded.scale',
			listId, r.id, scale);
	});
	return added;
}

/** Forget recipes none of whose items are left on the list (deleted, cleared or put away). */
const pruneRecipeRefs = (listId: string) =>
	run(`DELETE FROM shopping_list_recipes WHERE list_id = ? AND NOT EXISTS (
		SELECT 1 FROM shopping_item_sources s JOIN shopping_items i ON i.id = s.item_id WHERE i.list_id = shopping_list_recipes.list_id AND s.recipe_id = shopping_list_recipes.recipe_id)`, listId);

/** The recipes added to a list, in the order they were added, with their scale. */
export function listRecipeRefs(listId: string) {
	pruneRecipeRefs(listId);
	return all<{ id: string; slug: string; name: string; image: string | null; scale: number }>(
		'SELECT r.id, r.slug, r.name, r.image, l.scale FROM shopping_list_recipes l JOIN recipes r ON r.id = l.recipe_id WHERE l.list_id = ? ORDER BY l.rowid',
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
	if (unitKey(before.unit) === unitKey(after.unit)) return;
	const factor = convertTo(1, physicalUnit(before.unit), physicalUnit(after.unit));
	if (factor == null) {
		run('DELETE FROM shopping_item_sources WHERE item_id = ?', itemId);
		run('UPDATE shopping_items SET from_recipe = 0 WHERE id = ?', itemId);
	} else run('UPDATE shopping_item_sources SET quantity = quantity * ? WHERE item_id = ? AND quantity IS NOT NULL', factor, itemId);
}

/** A list's store order: aisle names, first to last. */
export function labelOrder(listId: string): string[] {
	try {
		const o = JSON.parse(get<{ o: string }>('SELECT label_order AS o FROM shopping_lists WHERE id = ?', listId)?.o ?? '[]');
		return Array.isArray(o) ? o.map(String) : [];
	} catch {
		return [];
	}
}

export function setLabelOrder(listId: string, order: string[]) {
	const clean = [...new Set(order.map((s) => String(s).trim()).filter(Boolean))].slice(0, 200);
	run('UPDATE shopping_lists SET label_order = ? WHERE id = ?', JSON.stringify(clean), listId);
}
