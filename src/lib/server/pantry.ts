import { all, get, run, tx } from './db';
import { getRecipe } from './recipes';
import { foodKey, physicalUnit, unitKey } from './foods';
import { convertTo } from '$lib/format';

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
		const amount = (p: Item) => (need == null ? null : unitKey(p.unit) === unitKey(ing.unit) ? need : convertTo(need, physicalUnit(ing.unit), physicalUnit(p.unit)));
		// Prefer stock in the same unit, then one we can convert to, then any.
		const p = candidates.find((c) => unitKey(c.unit) === unitKey(ing.unit)) ?? candidates.find((c) => amount(c) != null) ?? candidates[0];
		const use = p.quantity == null ? null : amount(p);
		out.push({
			index, food: ing.food, need, needUnit: ing.unit ?? null, pantryId: p.id, pantryFood: p.food,
			have: p.quantity, haveUnit: p.unit, use: use == null ? null : Number(use.toPrecision(6))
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
