/**
 * Food, unit and label (aisle) records.
 *
 * Ingredients, list items and pantry items keep their food and unit as text. A record adds what
 * text alone can't say: a plural, other names it goes by (aliases), an abbreviation, whether amounts
 * show as fractions, a food's aisle, that it's always on hand, and what can stand in for it.
 * Text that matches a record's plural, abbreviation or alias is read as that record.
 */
import { all, get, run, tx } from './db';
import { jsonList } from './json';
import { within, type Reach } from './households';
import type { Ingredient, IngredientMeta } from '$lib/types';
import { convertTo, convertible, converterUnit, singularUnit } from '$lib/format';
import { ALLERGENS, isAllergen, isDiet, type Allergen, type Diet } from '$lib/diet';
import { NUTRIENTS, positive, type FoodFacts, type FoodPrice, type NutrientValues } from '$lib/costing';

export interface FoodRecord {
	name: string;
	plural: string | null;
	aliases: string[];
	label: string | null;
	onHand: boolean;
	substitutes: string[];
	/** What it contains; null: worked out from its names (see $lib/diet) */
	allergens: Allergen[] | null;
	/** The most restrictive diet it fits; null: worked out from its names */
	diet: Diet | null;
	/** Cost and nutrition (see $lib/costing) */
	price: FoodPrice | null;
	per100g: NutrientValues | null;
	gramsEach: number | null;
	gramsPerMl: number | null;
}

export interface UnitRecord {
	name: string;
	plural: string | null;
	abbreviation: string | null;
	useAbbreviation: boolean;
	fraction: boolean;
	aliases: string[];
}

export interface LabelRecord {
	name: string;
	color: string | null;
}

const clean = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ');
export const key = (s: string) => s.trim().toLowerCase();

type FoodRow = {
	name: string; plural: string | null; aliases: string; label: string | null; on_hand: number; substitutes: string; allergens: string | null; diet: string | null;
	price: string | null; nutrition: string | null; grams_each: number | null; grams_per_ml: number | null;
};
type UnitRow = { name: string; plural: string | null; abbreviation: string | null; use_abbreviation: number; fraction: number; aliases: string };

const toFood = (r: FoodRow): FoodRecord => ({
	name: r.name, plural: r.plural || null, aliases: jsonList(r.aliases, { trim: true }), label: r.label || null, onHand: !!r.on_hand, substitutes: jsonList(r.substitutes, { trim: true }),
	allergens: r.allergens == null ? null : jsonList(r.allergens).filter(isAllergen), diet: isDiet(r.diet) ? r.diet : null,
	price: readPrice(r.price), per100g: readNutrients(r.nutrition), gramsEach: r.grams_each || null, gramsPerMl: r.grams_per_ml || null
});

function parse(s: string | null): unknown {
	try {
		return s ? JSON.parse(s) : null;
	} catch {
		return null;
	}
}

/** A price from a stored value or a form: an amount for a quantity of a unit (no unit: per piece). */
export function readPrice(v: unknown): FoodPrice | null {
	const o = (typeof v === 'string' ? parse(v) : v) as Record<string, unknown> | null;
	const amount = positive(o?.amount);
	if (!o || amount == null) return null;
	const unit = clean(o.unit) || null;
	return { amount, quantity: positive(o.quantity) || 1, unit };
}

/** Nutrition per 100 g from a stored value or a form: only the known nutrients, as numbers. Nothing: null. */
export function readNutrients(v: unknown): NutrientValues | null {
	const o = (typeof v === 'string' ? parse(v) : v) as Record<string, unknown> | null;
	if (!o || typeof o !== 'object') return null;
	const out: NutrientValues = {};
	for (const k of NUTRIENTS) {
		const n = positive(o[k]);
		if (n != null) out[k] = n;
	}
	return Object.keys(out).length ? out : null;
}

/** What costing needs to know about a food, from its record. */
export function foodFacts(name: string | null | undefined): FoodFacts {
	const r = foodRecord(name);
	// The price's unit in a spelling the converter knows, like the ingredient's ("Gramm" → "g").
	const price = r?.price ? { ...r.price, unit: physicalUnit(r.price.unit) } : null;
	return { price, per100g: r?.per100g ?? null, gramsEach: r?.gramsEach ?? null, gramsPerMl: r?.gramsPerMl ?? null };
}
const toUnit = (r: UnitRow): UnitRecord => ({
	name: r.name, plural: r.plural || null, abbreviation: r.abbreviation || null, useAbbreviation: !!r.use_abbreviation, fraction: !!r.fraction, aliases: jsonList(r.aliases, { trim: true })
});

/* ---------- lookup cache: every name a record goes by → the record ---------- */

let cache: { foods: Map<string, FoodRecord>; units: Map<string, UnitRecord>; unitsExact: Map<string, UnitRecord>; unitsPhysical: Map<string, UnitRecord>; physicalSpelling: Map<string, string>; abbrevKeys: Set<string>; longestUnit: number } | null = null;
/** Bumped whenever food or unit records change, so what's derived from them (recipes' allergens) knows to refresh. */
export let foodsVersion = 0;
/** The names of the foods changed since `foodsRefreshed`, as `key` writes them; null when it could be any. */
let changedFoods: Set<string> | null = null;
export const foodsChanged = (): ReadonlySet<string> | null => changedFoods;
export const foodsRefreshed = () => { changedFoods = new Set(); };
/** Records changed. `names`: every name, old and new, of the foods whose allergens, diet, cost or nutrition may be different. */
export const invalidate = (names?: Iterable<string | null>) => {
	cache = null;
	foodsVersion++;
	if (!names) changedFoods = null;
	else for (const n of names) if (n && changedFoods) changedFoods.add(key(n));
};
const namesOf = (f: Pick<FoodRecord, 'name' | 'plural' | 'aliases'>) => [f.name, f.plural, ...f.aliases];

function lookup() {
	if (cache) return cache;
	const foods = new Map<string, FoodRecord>();
	const units = new Map<string, UnitRecord>();
	const unitsExact = new Map<string, UnitRecord>();
	const unitsPhysical = new Map<string, UnitRecord>();
	const abbrevKeys = new Set<string>();
	const foodRows = all<FoodRow>('SELECT * FROM foods').map(toFood);
	// Names win over plurals, plurals over aliases, so one record's alias can't steal another's name.
	for (const pass of [0, 1, 2])
		for (const f of foodRows) {
			const names = pass === 0 ? [f.name] : pass === 1 ? [f.plural] : f.aliases;
			for (const n of names) if (n && !foods.has(key(n))) foods.set(key(n), f);
		}
	const unitRows = all<UnitRow>('SELECT * FROM units').map(toUnit);
	for (const pass of [0, 1, 2, 3])
		for (const u of unitRows) {
			const names = pass === 0 ? [u.name] : pass === 1 ? [u.plural] : pass === 2 ? [u.abbreviation] : u.aliases;
			for (const n of names) {
				if (!n) continue;
				// Abbreviations are case-sensitive ("T" is not "t"); everything else isn't.
				if (pass === 2) { abbrevKeys.add(abbrevKey(n)); if (!unitsExact.has(n.trim())) unitsExact.set(n.trim(), u); }
				else if (!units.has(key(n))) units.set(key(n), u);
			}
		}
	// The weight or volume each record stands for, so "tbsp" still finds the tablespoon record after its
	// abbreviation became "c. à s.". The name decides; without a convertible name, the other spellings
	// must agree ("T" read as tsp doesn't move a tablespoon record). Records whose name converts go first.
	const physicalSpelling = new Map<string, string>();
	for (const u of [...unitRows].sort((a, b) => Number(!converterUnit(a.name)) - Number(!converterUnit(b.name)))) {
		const spelling = converterUnit(u.name) ? u.name : agreedSpelling([u.abbreviation, u.plural, ...u.aliases]);
		if (!spelling) continue;
		physicalSpelling.set(u.name, spelling);
		const phys = converterUnit(spelling)!;
		if (!unitsPhysical.has(phys)) unitsPhysical.set(phys, u);
	}
	// The most words any unit spelling (name, plural, abbreviation or alias) has.
	const longestUnit = Math.max(1, ...unitRows.flatMap((u) => [u.name, u.plural, u.abbreviation, ...u.aliases]).map((s) => s?.trim().split(/\s+/).length ?? 0));
	return (cache = { foods, units, unitsExact, unitsPhysical, physicalSpelling, abbrevKeys, longestUnit });
}

const abbrevKey = (s: string) => key(s.trim().replace(/\.$/, ''));

/** The first spelling the converter knows, if every one it knows means the same unit. */
function agreedSpelling(spellings: (string | null)[]): string | null {
	const known = spellings.filter((s): s is string => !!s && !!converterUnit(s));
	return known.length && known.every((s) => converterUnit(s) === converterUnit(known[0])) ? known[0] : null;
}

export const foodRecord = (name: string | null | undefined) => (name ? (lookup().foods.get(key(name)) ?? null) : null);
export function unitRecord(name: string | null | undefined, byPhysical = true) {
	if (!name) return null;
	const c = lookup();
	const exact = c.units.get(key(name)) ?? c.unitsExact.get(name.trim()) ?? c.unitsExact.get(name.trim().replace(/\.$/, ''));
	if (exact || !byPhysical) return exact ?? null;
	// No spelling matches: the record for the same weight or volume, if one is. Not for another
	// case of an abbreviation ("tl" when a record is "TL"), which stays case-sensitive.
	if (c.abbrevKeys.has(abbrevKey(name))) return null;
	const phys = converterUnit(name);
	return (phys && c.unitsPhysical.get(phys)) || null;
}

/** A spelling of a unit that weights-and-volumes conversion understands ("Kilogramm" → "kg"), or the unit as it was. */
export function physicalUnit(u: string | null | undefined): string | null {
	if (!u) return u ?? null;
	if (convertible(u)) return u;
	const r = unitRecord(u);
	return (r && lookup().physicalSpelling.get(r.name)) || u;
}

/** The record's name for a food or unit, or the text as it was. */
export const canonFood = (s: string | null | undefined) => (s ? (foodRecord(s)?.name ?? s.trim()) : (s ?? null));
export const canonUnit = (s: string | null | undefined) => (s ? (unitRecord(s)?.name ?? s.trim()) : (s ?? null));
/** A comparison key: two foods are the same if their keys are equal. */
export const foodKey = (s: string | null | undefined) => (s ? key(canonFood(s)!) : '');
export const unitKey = (s: string | null | undefined) => (s ? singularUnit(key(canonUnit(s)!)) : '');
/** What an amount in one unit is multiplied by to be in another: 1 for the same unit, null when they don't convert. */
export const unitFactor = (from: string | null | undefined, to: string | null | undefined): number | null =>
	unitKey(from) === unitKey(to) ? 1 : convertTo(1, physicalUnit(from), physicalUnit(to));
/** An amount without the noise of converting and subtracting it (1 - 0.7 is 0.30000000000000004). */
export const tidyAmount = (n: number) => Number(n.toPrecision(6));

/**
 * Tidy a parsed ingredient with the records: a unit the rule-based parser didn't know
 * ("2 TL Salz" with a unit record TL) is split off the food, and both become their record's name.
 */
export function normalizeIngredient<T extends Pick<Ingredient, 'quantity' | 'unit' | 'food'>>(i: T): T {
	let { unit, food } = i;
	if (!unit && food && i.quantity != null) {
		// The longest run of leading words that names a unit: "cuillères à soupe huile", "TL Salz".
		const words = food.split(/\s+/);
		for (let n = Math.min(lookup().longestUnit, words.length - 1); n >= 1; n--) {
			const u = unitRecord(words.slice(0, n).join(' '), false);
			if (!u) continue;
			unit = u.name;
			food = words.slice(n).join(' ').replace(/^of\s+/i, '') || null;
			break;
		}
	}
	return { ...i, unit: unit ? canonUnit(unit) : (unit ?? null), food: food ? canonFood(food) : (food ?? null) };
}

/** Display details for an ingredient, from its food and unit records. */
export function metaFor(food: string | null | undefined, unit: string | null | undefined): IngredientMeta | undefined {
	const f = foodRecord(food);
	const u = unitRecord(unit);
	if (!f && !u) return undefined;
	const meta: IngredientMeta = {};
	if (f?.plural) meta.foodPlural = f.plural;
	if (f?.substitutes.length) meta.foodSubstitutes = f.substitutes;
	if (u) {
		if (u.plural) meta.unitPlural = u.plural;
		if (u.abbreviation) meta.unitAbbreviation = u.abbreviation;
		if (u.useAbbreviation) meta.useAbbreviation = true;
		if (!u.fraction) meta.fraction = false;
		// The spelling the converter knows, when the unit as stored isn't one ("Gramm" kept as an alias of gram).
		const phys = lookup().physicalSpelling.get(u.name);
		if (phys && unit && !convertible(unit)) meta.physicalUnit = phys;
	}
	return meta;
}

/* ---------- reading and writing records ---------- */

export const foodRecords = () => all<FoodRow>('SELECT * FROM foods ORDER BY name COLLATE NOCASE').map(toFood);
export const unitRecords = () => all<UnitRow>('SELECT * FROM units ORDER BY name COLLATE NOCASE').map(toUnit);
export const labels = () => all<LabelRecord>('SELECT name, color FROM labels ORDER BY name COLLATE NOCASE');
export const labelColors = () => Object.fromEntries(labels().filter((l) => l.color).map((l) => [l.name, l.color!])) as Record<string, string>;

/** A food without a record: every detail unset. */
export const EMPTY_FOOD: Omit<FoodRecord, 'name'> = {
	plural: null, aliases: [], label: null, onHand: false, substitutes: [], allergens: null, diet: null, price: null, per100g: null, gramsEach: null, gramsPerMl: null
};

const splitList = (v: unknown) =>
	[...new Set(String(v ?? '').split(/[;\n]/).map(clean).filter(Boolean))].slice(0, 50);

/** Lists within reach (see households.ts), as SQL for shopping_items. */
function itemsWithin(reach: Reach) {
	const w = within(reach, 'household_id');
	return reach ? { sql: `list_id IN (SELECT id FROM shopping_lists WHERE ${w.sql})`, params: w.params } : w;
}

export function saveFood(name: string, patch: Partial<Omit<FoodRecord, 'name'>> | Record<string, unknown>, reach: Reach = null) {
	const n = clean(name);
	if (!n) return;
	const cur = get<FoodRow>('SELECT * FROM foods WHERE name = ?', n);
	const p = patch as Record<string, unknown>;
	const val = <T>(k: string, from: (v: unknown) => T, fallback: T): T => (k in p ? from(p[k]) : fallback);
	const f: FoodRecord = cur ? toFood(cur) : { name: n, ...EMPTY_FOOD };
	const arr = (v: unknown) => (Array.isArray(v) ? v.map(clean).filter(Boolean) : splitList(v));
	const next = {
		plural: val('plural', (v) => clean(v) || null, f.plural),
		aliases: val('aliases', arr, f.aliases),
		label: val('label', (v) => clean(v) || null, f.label),
		onHand: val('onHand', (v) => v === true || v === 'on' || v === '1', f.onHand),
		substitutes: val('substitutes', arr, f.substitutes),
		// null (or "auto") goes back to working it out from the name
		allergens: val('allergens', (v) => (v == null || v === 'auto' ? null : (Array.isArray(v) ? v : String(v).split(',')).map((x) => String(x).trim()).filter(isAllergen)), f.allergens),
		diet: val('diet', (v) => (isDiet(String(v ?? '')) ? (String(v) as Diet) : null), f.diet),
		price: val('price', readPrice, f.price),
		per100g: val('per100g', readNutrients, f.per100g),
		gramsEach: val('gramsEach', (v) => positive(v) || null, f.gramsEach),
		gramsPerMl: val('gramsPerMl', (v) => positive(v) || null, f.gramsPerMl)
	};
	tx(() => {
		run(
			`INSERT INTO foods (name, plural, aliases, label, on_hand, substitutes, allergens, diet, price, nutrition, grams_each, grams_per_ml) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
			 ON CONFLICT(name) DO UPDATE SET plural = excluded.plural, aliases = excluded.aliases, label = excluded.label, on_hand = excluded.on_hand, substitutes = excluded.substitutes,
			 allergens = excluded.allergens, diet = excluded.diet, price = excluded.price, nutrition = excluded.nutrition, grams_each = excluded.grams_each, grams_per_ml = excluded.grams_per_ml`,
			cur?.name ?? n, next.plural, JSON.stringify(next.aliases), next.label, next.onHand, JSON.stringify(next.substitutes),
			next.allergens ? JSON.stringify(ALLERGENS.filter((a) => next.allergens!.includes(a))) : null, next.diet,
			next.price ? JSON.stringify(next.price) : null, next.per100g ? JSON.stringify(next.per100g) : null, next.gramsEach, next.gramsPerMl
		);
		if (next.label) run('INSERT OR IGNORE INTO labels (name) VALUES (?)', next.label);
	});
	// An aisle, a substitute or "on hand" says nothing about what's in a recipe.
	const facts = (x: Omit<FoodRecord, 'name'>) => JSON.stringify([x.plural, x.aliases, x.allergens, x.diet, x.price, x.per100g, x.gramsEach, x.gramsPerMl]);
	invalidate(cur && facts(f) === facts(next) ? [] : [...namesOf(f), ...namesOf({ ...next, name: f.name })]);
	// Open list items for this food, however they're spelled, move with it.
	if ('label' in p) {
		const k = foodKey(cur?.name ?? n);
		const w = itemsWithin(reach);
		tx(() => {
			for (const it of all<{ id: string; food: string }>(`SELECT id, food FROM shopping_items WHERE checked = 0 AND food IS NOT NULL AND ${w.sql}`, ...w.params))
				if (foodKey(it.food) === k) run('UPDATE shopping_items SET aisle = ? WHERE id = ?', next.label, it.id);
		});
	}
}

export function saveUnit(name: string, patch: Record<string, unknown>) {
	const n = clean(name);
	if (!n) return;
	const cur = get<UnitRow>('SELECT * FROM units WHERE name = ?', n);
	const u = cur ? toUnit(cur) : { name: n, plural: null, abbreviation: null, useAbbreviation: false, fraction: true, aliases: [] };
	const has = (k: string) => k in patch;
	const bool = (v: unknown) => v === true || v === 'on' || v === '1';
	run(
		'INSERT INTO units (name, plural, abbreviation, use_abbreviation, fraction, aliases) VALUES (?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET plural = excluded.plural, abbreviation = excluded.abbreviation, use_abbreviation = excluded.use_abbreviation, fraction = excluded.fraction, aliases = excluded.aliases',
		cur?.name ?? n,
		has('plural') ? clean(patch.plural) || null : u.plural,
		has('abbreviation') ? clean(patch.abbreviation) || null : u.abbreviation,
		has('useAbbreviation') ? bool(patch.useAbbreviation) : u.useAbbreviation,
		has('fraction') ? bool(patch.fraction) : u.fraction,
		JSON.stringify(has('aliases') ? (Array.isArray(patch.aliases) ? patch.aliases.map(clean).filter(Boolean) : splitList(patch.aliases)) : u.aliases)
	);
	invalidate();
}

/** A row of foods or units, whichever table renameRecord copies: every column is text or an integer. */
type RecordRow = Record<string, string | number | null>;

/** Move a food or unit record along with a rename (merging into an existing record keeps that one). With `stays` it's copied instead. */
export function renameRecord(table: 'foods' | 'units', from: string, to: string | null, stays = false) {
	const old = get<RecordRow>(`SELECT * FROM ${table} WHERE name = ?`, from);
	// Without a record there's still a new name to read allergens from.
	const names = table === 'foods' ? [from, to, ...(old ? namesOf(toFood(old as FoodRow)) : [])] : undefined;
	if (!old) return invalidate(names);
	if (!stays) run(`DELETE FROM ${table} WHERE name = ?`, from);
	if (to && !get(`SELECT 1 FROM ${table} WHERE name = ?`, to)) {
		const cols = Object.keys(old);
		run(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...cols.map((c) => (c === 'name' ? to : old[c])));
	}
	invalidate(names);
}

export function deleteFoodRecord(name: string) {
	const old = get<FoodRow>('SELECT * FROM foods WHERE name = ?', name);
	run('DELETE FROM foods WHERE name = ?', name);
	if (old) invalidate(namesOf(toFood(old)));
}
export const deleteUnitRecord = (name: string) => { run('DELETE FROM units WHERE name = ?', name); invalidate(); };

/** Add or recolour a label. */
export function saveLabel(name: string, color: string | null) {
	const n = clean(name);
	if (!n) return;
	const c = color && /^#[0-9a-f]{6}$/i.test(color) ? color : null;
	run('INSERT INTO labels (name, color) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET color = excluded.color', n, c);
}

/** The aisles Ladlewell guesses on its own. A rename is remembered, so later guesses land in the renamed aisle. */
export const BUILTIN_AISLES = ['Produce', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Pantry', 'Frozen', 'Drinks', 'Household'];
export const builtinAisle = (name: string) => get<{ name: string }>('SELECT name FROM builtin_aisles WHERE builtin = ?', name)?.name ?? name;
export const builtinAisles = () => BUILTIN_AISLES.map(builtinAisle);

/** Rename a label everywhere: foods, list items and each list's store order. Renaming onto another merges them. */
export function renameLabel(from: string, to: string, reach: Reach = null) {
	const n = clean(to);
	if (!n || n === from) return;
	tx(() => {
		const old = get<LabelRecord>('SELECT name, color FROM labels WHERE name = ?', from);
		run('DELETE FROM labels WHERE name = ?', from);
		run('INSERT INTO labels (name, color) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET color = coalesce(labels.color, excluded.color)', n, old?.color ?? null);
		run('UPDATE foods SET label = ? WHERE label = ? COLLATE NOCASE', n, from);
		const items = itemsWithin(reach);
		run(`UPDATE shopping_items SET aisle = ? WHERE aisle = ? COLLATE NOCASE AND ${items.sql}`, n, from, ...items.params);
		reorderLabels((o) => o.map((x) => (key(x) === key(from) ? n : x)), reach);
		run('UPDATE builtin_aisles SET name = ? WHERE name = ? COLLATE NOCASE', n, from);
		const builtin = BUILTIN_AISLES.find((b) => key(b) === key(from));
		if (builtin) run('INSERT OR IGNORE INTO builtin_aisles (builtin, name) VALUES (?, ?)', builtin, n);
		run('DELETE FROM builtin_aisles WHERE builtin = name');
	});
	invalidate([]);
}

export function deleteLabel(name: string, reach: Reach = null) {
	tx(() => {
		run('DELETE FROM labels WHERE name = ?', name);
		run('UPDATE foods SET label = NULL WHERE label = ? COLLATE NOCASE', name);
		const items = itemsWithin(reach);
		run(`UPDATE shopping_items SET aisle = NULL WHERE aisle = ? COLLATE NOCASE AND ${items.sql}`, name, ...items.params);
		reorderLabels((o) => o.filter((x) => key(x) !== key(name)), reach);
		run('DELETE FROM builtin_aisles WHERE name = ? COLLATE NOCASE', name);
	});
	invalidate([]);
}

function reorderLabels(fn: (order: string[]) => string[], reach: Reach) {
	const w = within(reach, 'household_id');
	for (const l of all<{ id: string; label_order: string }>(`SELECT id, label_order FROM shopping_lists WHERE label_order != '[]' AND ${w.sql}`, ...w.params)) {
		const next = [...new Set(fn(jsonList(l.label_order, { trim: true })))];
		run('UPDATE shopping_lists SET label_order = ? WHERE id = ?', JSON.stringify(next), l.id);
	}
}

/** Keep foods' substitutes from an import, for the foods that have none yet. All are looked up before any is saved: each save has the lookup made anew. */
export function importFoodSubstitutes(found: [food: string, substitutes: string[]][]) {
	const wanted = new Map<string, { name: string; substitutes: string[] }>();
	for (const [food, substitutes] of found) {
		const f = foodRecord(food);
		const name = f?.name ?? food;
		if (!f?.substitutes.length && substitutes.length && !wanted.has(key(name))) wanted.set(key(name), { name, substitutes });
	}
	for (const { name, substitutes } of wanted.values()) saveFood(name, { substitutes });
}
