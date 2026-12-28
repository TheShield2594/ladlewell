import type { Ingredient, IngredientMeta } from './types';
import { translate, type Params } from '$lib/i18n/catalog';

const FRACTIONS: [number, string][] = [
	[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'],
	[5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞']
];

/** Two decimals, or two figures of something smaller: 0.012 is not "0". */
const decimal = (q: number) => plain(q < 0.1 ? Number(q.toPrecision(2)) : Math.round(q * 100) / 100);

/** A number written out: JavaScript shows 0.0000001 as "1e-7", which reads back as 1. */
function plain(n: number): string {
	const s = String(n);
	return s.includes('e-') ? n.toFixed(Math.min(100, 1 - Math.floor(Math.log10(Math.abs(n))))).replace(/0+$/, '') : s;
}

/** 1.5 → "1½", 0.333 → "⅓", 2.45 → "2.45", 0.01 → "0.01". With fraction = false: 1.5 → "1.5". */
export function formatQuantity(q: number | null | undefined, fraction = true): string {
	if (q == null || !Number.isFinite(q) || q === 0) return '';
	if (!fraction || q < 0.1) return decimal(q);
	const whole = Math.floor(q + 1e-9);
	const frac = q - whole;
	if (frac < 0.02) return String(whole);
	for (const [v, s] of FRACTIONS) {
		if (Math.abs(frac - v) < 0.02) return whole ? `${whole}${s}` : s;
	}
	if (frac > 0.98) return String(whole + 1);
	return decimal(q);
}

/** "1h 30m". Pass the page language to get the local abbreviations; English otherwise. */
export function formatMinutes(min: number | null | undefined, lang?: string | null): string {
	if (!min || min <= 0) return '';
	const t = (key: string, params: Params) => translate(lang, key, params);
	const h = Math.floor(min / 60);
	const m = Math.round(min % 60);
	if (!h) return t('{m}m', { m });
	return m ? t('{h}h {m}m', { h, m }) : t('{h}h', { h });
}

/** A timer's length: "45s", "1m 30s", "20m". */
export function formatSeconds(seconds: number, lang?: string | null): string {
	const s = Math.max(0, Math.round(seconds));
	const rest = s % 60;
	return [formatMinutes((s - rest) / 60, lang), rest || !s ? `${rest}s` : ''].filter(Boolean).join(' ');
}

export function formatClock(totalSeconds: number): string {
	const s = Math.max(0, Math.round(totalSeconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

const PLURAL_UNITS = new Set(['cup', 'teaspoon', 'tablespoon', 'clove', 'can', 'tin', 'package', 'stick', 'slice', 'bunch', 'sprig', 'handful', 'piece', 'head', 'jar', 'bottle', 'pinch', 'dash', 'pint', 'quart', 'gallon', 'pound', 'ounce', 'gram', 'kilogram', 'liter', 'litre', 'milliliter', 'millilitre', 'packet', 'bag', 'fillet', 'leaf', 'rasher', 'batch', 'portion']);

/**
 * "2 tablespoon" → "2 tablespoons"; abbreviations (tbsp, g) are left alone.
 * With a unit record's details: its abbreviation if it prefers one, its own plural otherwise.
 */
export function unitFor(unit: string | null | undefined, qty: number | null | undefined, meta?: IngredientMeta | null): string {
	if (!unit) return '';
	if (meta?.useAbbreviation && meta.unitAbbreviation) return meta.unitAbbreviation;
	if (meta?.unitPlural) return qty != null && qty > 1 ? meta.unitPlural : unit;
	return qty != null && qty > 1 && PLURAL_UNITS.has(unit.toLowerCase()) ? pluralUnit(unit) : unit;
}

const pluralUnit = (unit: string) => (unit.toLowerCase() === 'leaf' ? 'leaves' : /(ch|sh|s)$/i.test(unit) ? unit + 'es' : unit + 's');
const SINGULAR_UNITS = new Map([...PLURAL_UNITS].map((u) => [pluralUnit(u), u]));
/** "cloves" → "clove", for the units whose plural `unitFor` knows; anything else as it was. */
export const singularUnit = (unit: string): string => SINGULAR_UNITS.get(unit.toLowerCase()) ?? unit;

/** A food's plural name from its record when there is more than one. */
export function foodFor(food: string | null | undefined, qty: number | null | undefined, meta?: IngredientMeta | null): string {
	if (!food) return '';
	return qty != null && qty > 1 && meta?.foodPlural ? meta.foodPlural : food;
}

/** What can stand in for an ingredient: the line's own substitutes, then the food's. */
export function substitutesOf(i: Ingredient): string[] {
	const seen = new Set<string>();
	return [...(i.substitutes ?? []), ...(i.meta?.foodSubstitutes ?? [])].filter((s) => {
		const k = s.trim().toLowerCase();
		if (!k || seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}

const AMOUNT_LIKE = /^(to taste|as needed|for serving|to serve|optional|for garnish|a pinch|pinch|some)$/i;

export function ingredientText(i: Ingredient, scale = 1): string {
	const hasParsed = i.food || i.unit || i.quantity;
	if (!hasParsed) return i.note || i.originalText || '';
	const q = i.quantity ? i.quantity * scale : null;
	return [q ? formatQuantity(q, i.meta?.fraction ?? true) : '', unitFor(i.unit, q, i.meta), foodFor(i.food, q, i.meta)].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '');
}

/** Split an ingredient into the "what" and the "how much" for the two-column list. */
export function ingredientColumns(i: Ingredient, scale = 1, system: UnitSystem = 'original'): { what: string; amount: string } {
	if (!i.food) {
		const text = i.note || i.originalText || '';
		return { what: text, amount: '' };
	}
	const c = convertAmount(i.quantity ? i.quantity * scale : null, i.unit, system, physicalOf(i.meta));
	const q = c.quantity;
	// The unit record only describes the unit as written, not one it was converted to.
	const meta = c.unit === i.unit ? i.meta : undefined;
	const amount = [q ? formatQuantity(q, meta?.fraction ?? true) : '', unitFor(c.unit, q, meta)].filter(Boolean).join(' ');
	const food = foodFor(i.food, i.quantity ? i.quantity * scale : null, i.meta);
	if (!amount && i.note && AMOUNT_LIKE.test(i.note.trim())) return { what: food, amount: i.note.trim() };
	return { what: food + (i.note ? `, ${i.note}` : ''), amount: amount || '' };
}

export function slugify(s: string): string {
	return (
		s
			.normalize('NFKD')
			.replace(/[̀-ͯ]/g, '')
			.toLowerCase()
			.replace(/&/g, ' and ')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 80) || 'recipe'
	);
}

/**
 * The slug of a tag, category or tool. Unlike a recipe's, which is its web address, it keeps the letters of every
 * script, so "суп" and "和食" stay two tags. A name without letters or digits ("🍕") goes by its characters.
 */
export function termSlug(name: string): string {
	const slug = name
		.normalize('NFKD')
		// What only styles the character before it, as in "❤️", isn't part of a word.
		.replace(/[\ufe00-\ufe0f\p{Me}]/gu, '')
		// An accent on a Latin letter goes ("crème" → "creme"); elsewhere it makes another letter (й isn't и).
		.replace(/(\p{Script=Latin})[\u0300-\u036f]+/gu, '$1')
		.normalize('NFC')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '');
	const short = [...slug].slice(0, 80).join('');
	return short || [...name.trim()].slice(0, 12).map((c) => c.codePointAt(0)!.toString(16)).join('-') || 'term';
}

/** A day written as YYYY-MM-DD (the shape dates travel in; not a check that the day exists). */
export const isIsoDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Whether a value is a day the calendar has: 2027-02-30 and 2027-13-01 aren't. */
export const isRealDay = (s: unknown): s is string => {
	if (!isIsoDate(s)) return false;
	const d = new Date(s + 'T12:00:00');
	return !Number.isNaN(d.getTime()) && isoDate(d) === s;
};

export function isoDate(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

/* ---------- unit conversion ---------- */

const VOLUME: Record<string, number> = { tsp: 4.929, tbsp: 14.787, cup: 236.59, 'fl oz': 29.574, pint: 473.18, quart: 946.35, gallon: 3785.4, ml: 1, l: 1000, dl: 100, cl: 10 };
const MASS: Record<string, number> = { oz: 28.3495, lb: 453.592, g: 1, kg: 1000, mg: 0.001 };
const ALIASES: Record<string, string> = {
	teaspoon: 'tsp', teaspoons: 'tsp', t: 'tsp', tsps: 'tsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tbs: 'tbsp', tbsps: 'tbsp', tbl: 'tbsp',
	cups: 'cup', c: 'cup', 'fluid ounce': 'fl oz', 'fluid ounces': 'fl oz', 'fl. oz': 'fl oz', 'fl oz.': 'fl oz', pints: 'pint', pt: 'pint', quarts: 'quart', qt: 'quart',
	gallons: 'gallon', gal: 'gallon', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
	ounce: 'oz', ounces: 'oz', pound: 'lb', pounds: 'lb', lbs: 'lb', gram: 'g', grams: 'g', gr: 'g', kilogram: 'kg', kilograms: 'kg', kgs: 'kg', milligram: 'mg', milligrams: 'mg',
	// The spoon abbreviations of the other languages Ladlewell speaks
	tl: 'tsp', el: 'tbsp', cdta: 'tsp', cda: 'tbsp', 'c. à c': 'tsp', 'c. à s': 'tbsp', cc: 'tsp', cs: 'tbsp', 'c. chá': 'tsp', 'c. sopa': 'tbsp'
};

export type UnitSystem = 'original' | 'metric' | 'us';

const canon = (u: string) => {
	const k = u.trim().toLowerCase().replace(/\.$/, '');
	return ALIASES[k] ?? k;
};

const round = (n: number, step: number) => Math.round(n / step) * step;

/** Convert an amount between metric and US units. Spoons stay spoons in metric; unknown units are left alone. */
export function convertAmount(qty: number | null | undefined, unit: string | null | undefined, to: UnitSystem, physical?: string | null): { quantity: number | null; unit: string | null } {
	if (to === 'original' || qty == null || !unit) return { quantity: qty ?? null, unit: unit ?? null };
	// A unit record's own name ("Gramm") converts through the spelling the converter knows ("g"):
	// its abbreviation, plural or one of its aliases.
	const u = !known(unit) && physical && known(physical) ? canon(physical) : canon(unit);
	if (to === 'metric') {
		if (u in MASS && (u === 'oz' || u === 'lb')) {
			const g = qty * MASS[u];
			return g >= 1000 ? { quantity: round(g / 1000, 0.05), unit: 'kg' } : { quantity: g >= 100 ? round(g, 5) : Math.round(g), unit: 'g' };
		}
		if (u in VOLUME && !['tsp', 'tbsp', 'ml', 'l', 'dl', 'cl'].includes(u)) {
			const ml = qty * VOLUME[u];
			return ml >= 1000 ? { quantity: round(ml / 1000, 0.05), unit: 'l' } : { quantity: ml >= 100 ? round(ml, 5) : Math.round(ml), unit: 'ml' };
		}
		return { quantity: qty, unit };
	}
	if (u === 'g' || u === 'kg' || u === 'mg') {
		const oz = (qty * MASS[u]) / MASS.oz;
		return oz >= 16 ? { quantity: round(oz / 16, 0.25), unit: 'lb' } : { quantity: oz >= 2 ? round(oz, 0.5) : round(oz, 0.25) || 0.25, unit: 'oz' };
	}
	if (u === 'ml' || u === 'l' || u === 'dl' || u === 'cl') {
		const ml = qty * VOLUME[u];
		if (ml < 14) return { quantity: round(ml / VOLUME.tsp, 0.25) || 0.25, unit: 'tsp' };
		if (ml < 59) return { quantity: round(ml / VOLUME.tbsp, 0.5) || 0.5, unit: 'tbsp' };
		return { quantity: round(ml / VOLUME.cup, 0.125), unit: 'cup' };
	}
	return { quantity: qty, unit };
}

const known = (u: string) => canon(u) in VOLUME || canon(u) in MASS;
/** The converter's own name for a unit ("tablespoons", "EL" → "tbsp"), or null if it can't convert it. */
export const converterUnit = (u: string | null | undefined) => (u && known(u) ? canon(u) : null);
export const convertible = (unit: string | null | undefined, physical?: string | null) => !!unit && (known(unit) || (!!physical && known(physical)));
/** The spelling of an ingredient's unit the converter knows, from its unit record. */
export const physicalOf = (meta?: IngredientMeta | null) => meta?.physicalUnit ?? meta?.unitAbbreviation;

/**
 * The same amount in another unit, if both are weights or both volumes ("1 kg" → 1000 "g").
 * Same unit (or both without one) passes through; anything else is null.
 */
export function convertTo(qty: number, from: string | null | undefined, to: string | null | undefined): number | null {
	const a = from ? canon(from) : '';
	const b = to ? canon(to) : '';
	if (a === b) return qty;
	if (a in MASS && b in MASS) return (qty * MASS[a]) / MASS[b];
	if (a in VOLUME && b in VOLUME) return (qty * VOLUME[a]) / VOLUME[b];
	return null;
}

/** Text from a recipe as a web address safe to link to, spelled out in full; null for anything else (`javascript:`, "Grandma"). */
export function webUrl(s: string | null | undefined): string | null {
	try {
		const u = new URL(s ?? '');
		return /^https?:$/.test(u.protocol) ? u.href : null;
	} catch {
		return null;
	}
}
