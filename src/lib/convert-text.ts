/**
 * Metric ↔ US inside a recipe's sentences: "Bake at 350°F in a 9-inch tin" → "Bake at 180 °C in a 23 cm tin".
 * Amounts already given both ways ("180°C/350°F", "450 g (1 lb)") are left as written.
 */
import { convertAmount, formatQuantity, unitFor, type UnitSystem } from './format';

const F_TO_C = (f: number) => ((f - 32) * 5) / 9;
const C_TO_F = (c: number) => (c * 9) / 5 + 32;
const nearest = (n: number, step: number) => Math.round(n / step) * step;
/** Oven temperatures land on the numbers ovens have; lower ones (meat, milk, sugar) stay exact. */
const toC = (f: number) => (f >= 250 ? nearest(F_TO_C(f), 10) : Math.round(F_TO_C(f)));
const toF = (c: number) => (c >= 120 ? nearest(C_TO_F(c), 25) : Math.round(C_TO_F(c)));

const RANGE = String.raw`(?:\s*(?:-|–|—|to)\s*)`;
// "350°F", "180 degrees C", "350 to 375°F", "180C": a bare letter counts only after three digits ("2 C" may be cups).
const TEMP = new RegExp(String.raw`(?<![\d.,/])((?:(?<![^\s(])[-−]|(?<!\p{L})minus\s)?\d{1,3})(?:\s*[°º])?(?:${RANGE}([-−]?\d{1,3}))?(?:\s*(?:°|º|degrees?|deg\.?)\s*(fahrenheit|celsius|centigrade|f|c)|(?<=\d{3})\s?(f|c)|\s+(fahrenheit|celsius|centigrade))(?![\p{L}\d])`, 'giu');

const FRACTION: Record<string, number> = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };
const NUM = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?\s?[½⅓⅔¼¾⅛⅜⅝⅞]|\d+(?:[.,]\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞])`;
const US = String.raw`cups?|fl\.?\s?oz\.?|fluid\sounces?|ounces?|oz\.?|pounds?|lbs?\.?|pints?|quarts?|gallons?|inch(?:es)?|["”″]`;
const METRIC = String.raw`grams?|g|kilograms?|kg|millilit(?:er|re)s?|ml|dl|cl|lit(?:er|re)s?|l|centimet(?:er|re)s?|cm`;
const amounts = (units: string) => new RegExp(String.raw`(?<![\d.,/½⅓⅔¼¾⅛⅜⅝⅞\p{L}"“])(${NUM})(?:${RANGE}(${NUM}))?[\s-]?(${units})(?![\p{L}\d])`, 'giu');
// "9 x 13-inch", "20 × 30 × 5 cm": one unit for the lot.
const BY = String.raw`(?:\s*[x×]\s*|\s+by\s+|-by-)`;
const sides = (unit: string) => new RegExp(String.raw`(?<![\d.,/½⅓⅔¼¾⅛⅜⅝⅞\p{L}"“])(${NUM}(?:${BY}${NUM}){1,2})[\s-]?(?:${unit})(?![\p{L}\d])`, 'giu');
const SIDES = { metric: sides(String.raw`inch(?:es)?|["”″]`), us: sides('centimet(?:er|re)s?|cm') };
const FROM = { metric: amounts(US), us: amounts(METRIC) };

function read(s: string): number {
	const t = s.trim().replace(',', '.');
	let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
	if (m) return +m[1] + +m[2] / +m[3];
	m = t.match(/^(\d+)\/(\d+)$/);
	if (m) return +m[1] / +m[2];
	m = t.match(/^([\d.]*)\s?([½⅓⅔¼¾⅛⅜⅝⅞])$/);
	if (m) return (m[1] ? +m[1] : 0) + FRACTION[m[2]];
	return +t;
}

/** The unit's name as convertAmount knows it, or "in"/"cm" for lengths. */
function unitName(raw: string): string {
	const u = raw.toLowerCase().replace(/\s+/g, ' ');
	if (/^(inch|["”″])/.test(u)) return 'in';
	if (/^(cm|centi)/.test(u)) return 'cm';
	if (/^fl/.test(u)) return 'fl oz';
	return u.replace(/\.$/, '');
}

function convertOne(q: number, unit: string, to: 'metric' | 'us'): { quantity: number; unit: string } | null {
	if (unit === 'in') return { quantity: q * 2.54 >= 3 ? Math.round(q * 2.54) : nearest(q * 2.54, 0.5) || 0.5, unit: 'cm' };
	if (unit === 'cm') return { quantity: nearest(q / 2.54, q >= 12 ? 1 : 0.25) || 0.25, unit: '″' };
	const c = convertAmount(q, unit, to);
	return c.quantity == null || !c.unit || c.unit === unit ? null : { quantity: c.quantity, unit: c.unit };
}

/** What stands right beside a match: "180°C/350°F", "1 lb (450 g)", "350°F or 180°C". */
const besides = (text: string, at: number, length: number, other: RegExp) => {
	const before = text.slice(Math.max(0, at - 24), at).match(/[^.;,)]*[/(=|]\s*$|\S+(?:\s\S+)?\s+or\s+$/i)?.[0] ?? '';
	const after = text.slice(at + length, at + length + 24).match(/^\s*(?:fan|convection)?\s*(?:[/(=|]|or\s)[^.;)]*/i)?.[0] ?? '';
	const has = (s: string) => { other.lastIndex = 0; return other.test(s); };
	return has(before) || has(after);
};
const TEMP_IN = { f: /\d\s*(?:[°º]|degrees?)?\s*(?:f|fahrenheit)(?!\p{L})/iu, c: /\d\s*(?:[°º]|degrees?)?\s*(?:c|celsius|centigrade)(?!\p{L})/iu };

export function convertText(text: string, to: UnitSystem): string {
	if (to === 'original' || !text) return text;
	const temps = text.replace(TEMP, (whole, a: string, b: string | undefined, s1: string | undefined, s2: string | undefined, s3: string | undefined, at: number) => {
		const from = (s1 ?? s2 ?? s3)![0].toLowerCase() as 'f' | 'c';
		const target = to === 'metric' ? 'c' : 'f';
		if (from === target || besides(text, at, whole.length, TEMP_IN[target])) return whole;
		const conv = target === 'c' ? toC : toF;
		const degrees = (s: string) => conv(Number(s.replace(/^(?:minus\s|−)/i, '-')));
		const x = degrees(a);
		const y = b ? degrees(b) : x;
		return `${x === y ? x : x < 0 || y < 0 ? `${x} – ${y}` : `${x}–${y}`} °${target.toUpperCase()}`;
	});
	const other = to === 'metric' ? FROM.us : FROM.metric;
	const sized = temps.replace(SIDES[to], (whole, all: string, at: number) => {
		if (besides(temps, at, whole.length, other)) return whole;
		const n = all.split(new RegExp(BY, 'iu'));
		// "2 x 20 cm tins" counts tins: the first number is no side of anything.
		const count = n.length === 2 && /^\d$/.test(n[0]) && read(n[0]) * 4 < read(n[1]);
		const lengths = n.slice(count ? 1 : 0).map((s) => convertOne(read(s), to === 'metric' ? 'in' : 'cm', to)!);
		const shown = lengths.map((c) => formatQuantity(c.quantity, to === 'us')).join(' × ') + (to === 'us' ? '″' : ' cm');
		return count ? `${n[0]} × ${shown}` : shown;
	});
	return sized.replace(FROM[to], (whole, a: string, b: string | undefined, raw: string, at: number) => {
		if (besides(sized, at, whole.length, other)) return whole;
		const unit = unitName(raw);
		// The last side of a size left as written above.
		if ((unit === 'in' || unit === 'cm') && /[\d½⅓⅔¼¾⅛⅜⅝⅞](?:\s*[x×]\s*|\s+by\s+|-by-)$/i.test(sized.slice(Math.max(0, at - 24), at))) return whole;
		const x = convertOne(read(a), unit, to);
		if (!x) return whole;
		const y = b ? convertOne(read(b), unit, to) : null;
		// Centimetres read as decimals; inches as fractions, with their mark.
		const show = (c: { quantity: number; unit: string }) => formatQuantity(c.quantity, c.unit !== 'cm');
		const named = (c: { quantity: number; unit: string }) => (c.unit === '″' ? `${show(c)}″` : `${show(c)} ${unitFor(c.unit, c.quantity)}`);
		if (!y || (y.unit === x.unit && y.quantity === x.quantity)) return named(x);
		return y.unit === x.unit ? `${show(x)}–${named(y)}` : `${named(x)} – ${named(y)}`;
	});
}
