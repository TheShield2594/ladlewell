import type { Ingredient } from './types';

const FRACTIONS: [number, string][] = [
	[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'],
	[5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞']
];

/** 1.5 → "1½", 0.333 → "⅓", 2.37 → "2.37" */
export function formatQuantity(q: number | null | undefined): string {
	if (q == null || !Number.isFinite(q) || q === 0) return '';
	const whole = Math.floor(q + 1e-9);
	const frac = q - whole;
	if (frac < 0.02) return String(whole);
	for (const [v, s] of FRACTIONS) {
		if (Math.abs(frac - v) < 0.02) return whole ? `${whole}${s}` : s;
	}
	if (frac > 0.98) return String(whole + 1);
	return String(Math.round(q * 100) / 100);
}

export function formatMinutes(min: number | null | undefined): string {
	if (!min || min <= 0) return '';
	const h = Math.floor(min / 60);
	const m = Math.round(min % 60);
	if (!h) return `${m}m`;
	return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatClock(totalSeconds: number): string {
	const s = Math.max(0, Math.round(totalSeconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

const PLURAL_UNITS = new Set(['cup', 'teaspoon', 'tablespoon', 'clove', 'can', 'package', 'stick', 'slice', 'bunch', 'sprig', 'handful', 'piece', 'head', 'jar', 'bottle', 'pinch', 'dash', 'pint', 'quart', 'gallon', 'pound', 'ounce', 'gram', 'kilogram', 'liter', 'litre', 'milliliter', 'millilitre', 'packet', 'bag', 'fillet', 'leaf', 'rasher']);

/** "2 tablespoon" → "2 tablespoons"; abbreviations (tbsp, g) are left alone. */
export function unitFor(unit: string | null | undefined, qty: number | null | undefined): string {
	if (!unit) return '';
	if (qty != null && qty > 1 && PLURAL_UNITS.has(unit.toLowerCase())) {
		if (unit.toLowerCase() === 'leaf') return 'leaves';
		return /(ch|sh|s)$/i.test(unit) ? unit + 'es' : unit + 's';
	}
	return unit;
}

const AMOUNT_LIKE = /^(to taste|as needed|for serving|to serve|optional|for garnish|a pinch|pinch|some)$/i;

export function ingredientText(i: Ingredient, scale = 1): string {
	const hasParsed = i.food || i.unit || i.quantity;
	if (!hasParsed) return i.note || i.originalText || '';
	const q = i.quantity ? i.quantity * scale : null;
	return [q ? formatQuantity(q) : '', unitFor(i.unit, q), i.food].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '');
}

/** Split an ingredient into the "what" and the "how much" for the two-column list. */
export function ingredientColumns(i: Ingredient, scale = 1): { what: string; amount: string } {
	if (!i.food) {
		const text = i.note || i.originalText || '';
		return { what: text, amount: '' };
	}
	const q = i.quantity ? i.quantity * scale : null;
	const amount = [q ? formatQuantity(q) : '', unitFor(i.unit, q)].filter(Boolean).join(' ');
	if (!amount && i.note && AMOUNT_LIKE.test(i.note.trim())) return { what: i.food, amount: i.note.trim() };
	return { what: i.food + (i.note ? `, ${i.note}` : ''), amount: amount || '' };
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

export function isoDate(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}
