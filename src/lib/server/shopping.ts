import { all, get, run, tx, uid } from './db';
import { getRecipe } from './recipes';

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
/** Your own aisle choices (set on a list item or in Organize) win over the built-in guesses. */
export function guessAisle(food: string | null): string | null {
	if (!food) return null;
	const own = get<{ aisle: string }>('SELECT aisle FROM aisle_overrides WHERE food = ?', food.trim().toLowerCase());
	if (own) return own.aisle;
	return AISLES.find(([re]) => re.test(food))?.[1] ?? null;
}

export const DEFAULT_AISLES = ['Produce', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Pantry', 'Frozen', 'Drinks', 'Household'];

/** Add a recipe's ingredients to a list, merging rows with the same food + unit. Skips what the pantry says you have. */
export function addRecipeToList(listId: string, recipeId: string, scale = 1, opts: { skipPantry?: boolean } = {}) {
	const r = getRecipe(recipeId);
	if (!r) return 0;
	const pantry = opts.skipPantry
		? new Set(
				all<{ food: string }>(
					'SELECT lower(food) AS food FROM pantry_items WHERE (quantity IS NULL OR quantity > 0) AND household_id = (SELECT household_id FROM shopping_lists WHERE id = ?)',
					listId
				).map((p) => p.food)
			)
		: new Set<string>();
	let added = 0;
	tx(() => {
		let pos = (get<{ p: number }>('SELECT coalesce(max(position), 0) AS p FROM shopping_items WHERE list_id = ?', listId)?.p ?? 0) + 1;
		for (const i of r.ingredients) {
			const food = i.food?.trim() || null;
			const text = food ?? (i.note || i.originalText || '').trim();
			if (!text) continue;
			if (food && pantry.has(food.toLowerCase())) continue;
			const qty = i.quantity ? i.quantity * scale : null;
			if (food) {
				const same = get<{ id: string; quantity: number | null }>(
					"SELECT id, quantity FROM shopping_items WHERE list_id = ? AND checked = 0 AND lower(food) = lower(?) AND coalesce(unit,'') = coalesce(?,'')",
					listId, food, i.unit ?? null
				);
				if (same) {
					run('UPDATE shopping_items SET quantity = ? WHERE id = ?', same.quantity != null && qty != null ? same.quantity + qty : (same.quantity ?? qty), same.id);
					added++;
					continue;
				}
			}
			run('INSERT INTO shopping_items (id, list_id, position, quantity, unit, food, note, aisle, recipe_id) VALUES (?,?,?,?,?,?,?,?,?)',
				uid(), listId, pos++, food ? qty : null, food ? i.unit : null, text, food ? i.note : null, guessAisle(text), r.id);
			added++;
		}
	});
	return added;
}
