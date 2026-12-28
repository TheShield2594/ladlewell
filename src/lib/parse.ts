import type { Ingredient } from './types';

const UNICODE_FRACTIONS: Record<string, number> = {
	'½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅕': 0.2, '⅖': 0.4, '⅗': 0.6,
	'⅘': 0.8, '⅙': 1 / 6, '⅚': 5 / 6, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875
};

/**
 * Turn any duration the wild throws at us into minutes:
 * ISO 8601 ("PT1H30M", "P0DT0H45M"), prose ("1 hour 30 minutes", "1 1/2 hrs", "90 min"),
 * clock ("1:30"), plain numbers (treated as minutes).
 */
export function parseDuration(input: unknown): number | null {
	if (input == null || input === '') return null;
	if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? Math.round(input) : null;
	let s = String(input).trim().toLowerCase();
	if (!s) return null;

	const iso = s.match(/^p(?:(\d+(?:\.\d+)?)d)?(?:t(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?)?$/);
	if (iso && s !== 'p') {
		const [, d, h, m, sec] = iso.map((x) => (x ? parseFloat(x) : 0)) as number[];
		const total = d * 1440 + h * 60 + m + sec / 60;
		return total > 0 ? Math.round(total) : null;
	}

	const clock = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
	if (clock) return parseInt(clock[1]) * 60 + parseInt(clock[2]) + Math.round(parseInt(clock[3] ?? '0') / 60);

	for (const [ch, v] of Object.entries(UNICODE_FRACTIONS)) s = s.replaceAll(ch, ` ${v}`);
	s = s.replace(/(\d+)\s+(\d+)\/(\d+)/g, (_, w, n, d) => String(+w + +n / +d));
	s = s.replace(/(\d+)\/(\d+)/g, (_, n, d) => String(+n / +d));
	s = s.replace(/(\d)\s+(0?\.\d+)/g, (_, a, b) => String(+a + +b));

	let total = 0;
	let found = false;
	const re = /(\d+(?:\.\d+)?)\s*(days?|d\b|hours?|hrs?|h\b|minutes?|mins?|m\b|seconds?|secs?|s\b)/g;
	for (const m of s.matchAll(re)) {
		found = true;
		const n = parseFloat(m[1]);
		const u = m[2][0];
		total += u === 'd' ? n * 1440 : u === 'h' ? n * 60 : u === 's' ? n / 60 : n;
	}
	if (found) return total > 0 ? Math.round(total) : null;
	const bare = s.match(/^(\d+(?:\.\d+)?)$/);
	if (bare) return Math.round(parseFloat(bare[1])) || null;
	return null;
}

/** "4 servings", "Serves 4-6", "12 cookies", 4 → 4 */
export function parseServings(input: unknown): number | null {
	if (input == null) return null;
	if (typeof input === 'number') return input > 0 ? input : null;
	if (Array.isArray(input)) {
		for (const x of input) {
			const v = parseServings(x);
			if (v) return v;
		}
		return null;
	}
	const m = String(input).match(/(\d+(?:\.\d+)?)/);
	return m ? parseFloat(m[1]) || null : null;
}

const UNITS: Record<string, string> = {
	teaspoon: 'tsp', teaspoons: 'tsp', tsp: 'tsp', 'tsp.': 'tsp', t: 'tsp',
	tablespoon: 'tbsp', tablespoons: 'tbsp', tbsp: 'tbsp', 'tbsp.': 'tbsp', tbs: 'tbsp', tbl: 'tbsp', T: 'tbsp',
	cup: 'cup', cups: 'cups', c: 'cup', 'c.': 'cup',
	ounce: 'oz', ounces: 'oz', oz: 'oz', 'oz.': 'oz',
	'fl oz': 'fl oz', 'fluid ounce': 'fl oz', 'fluid ounces': 'fl oz',
	pound: 'lb', pounds: 'lb', lb: 'lb', lbs: 'lb', 'lb.': 'lb',
	gram: 'g', grams: 'g', g: 'g', gr: 'g', kilogram: 'kg', kilograms: 'kg', kg: 'kg',
	milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', ml: 'ml',
	liter: 'l', liters: 'l', litre: 'l', litres: 'l', l: 'l', dl: 'dl', cl: 'cl',
	pint: 'pint', pints: 'pints', quart: 'quart', quarts: 'quarts', gallon: 'gallon', gallons: 'gallons',
	pinch: 'pinch', pinches: 'pinches', dash: 'dash', dashes: 'dashes', clove: 'clove', cloves: 'cloves',
	can: 'can', cans: 'cans', package: 'package', packages: 'packages', pkg: 'package', stick: 'stick', sticks: 'sticks',
	slice: 'slice', slices: 'slices', bunch: 'bunch', bunches: 'bunches', sprig: 'sprig', sprigs: 'sprigs',
	handful: 'handful', handfuls: 'handfuls', batch: 'batch', batches: 'batches', portion: 'portion', portions: 'portions', piece: 'piece', pieces: 'pieces', head: 'head', heads: 'heads',
	jar: 'jar', jars: 'jars', bottle: 'bottle', bottles: 'bottles', knob: 'knob'
};

function readNumber(s: string): { value: number; rest: string } | null {
	let str = s;
	for (const [ch, v] of Object.entries(UNICODE_FRACTIONS)) str = str.replace(new RegExp(`(\\d)?${ch}`), (_, d) => (d ? `${d} ${v}` : `${v}`));
	const m = str.match(/^\s*(\d+(?:[.,]\d+)?)(?:\s+(\d+)\/(\d+)|\s+(0?\.\d+))?(?:\/(\d+))?(?:\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?(?:\/\d+)?))?/);
	if (!m || !m[0].trim()) return null;
	let value = parseFloat(m[1].replace(',', '.'));
	if (m[5]) value = value / parseFloat(m[5]);
	if (m[2] && m[3]) value += +m[2] / +m[3];
	if (m[4]) value += parseFloat(m[4]);
	return { value, rest: str.slice(m[0].length) };
}

/**
 * Best-effort split of a free-text ingredient line into quantity / unit / food / note.
 * Anything we can't place lands in `note` so nothing is ever lost.
 */
export function parseIngredient(line: string): Ingredient {
	const original = line.trim().replace(/\s+/g, ' ');
	if (!original) return { note: '' };
	let rest = original.replace(/^[-•*▢□☐]\s*/, '');
	const num = readNumber(rest);
	if (!num) return { food: null, note: rest, originalText: original };
	rest = num.rest.trim();

	let unit: string | null = null;
	const parens = rest.match(/^\(([^)]*)\)\s*/);
	let sizeNote = '';
	if (parens) {
		sizeNote = parens[1];
		rest = rest.slice(parens[0].length);
	}
	const two = rest.match(/^(fl\.?\s*oz|fluid ounces?)\b\.?\s*/i);
	if (two) {
		unit = 'fl oz';
		rest = rest.slice(two[0].length);
	} else {
		const word = rest.match(/^([A-Za-z]+\.?)(\s+of)?\s+/);
		if (word) {
			const raw = word[1];
			const key = UNITS[raw] ? raw : UNITS[raw.toLowerCase()] && raw.length > 1 ? raw.toLowerCase() : null;
			if (key) {
				unit = UNITS[key];
				rest = rest.slice(word[0].length);
			}
		}
	}

	let food = rest;
	let note = sizeNote;
	const comma = rest.indexOf(',');
	if (comma > 0) {
		food = rest.slice(0, comma).trim();
		note = [sizeNote, rest.slice(comma + 1).trim()].filter(Boolean).join(', ');
	}
	const trailing = food.match(/\s*\(([^)]*)\)\s*$/);
	if (trailing) {
		food = food.slice(0, trailing.index).trim();
		note = [note, trailing[1]].filter(Boolean).join(', ');
	}
	return { quantity: num.value, unit, food: food || null, note: note || null, originalText: original };
}

// Hour, minute and second words in the languages Ladlewell speaks ("20 Minuten", "1 hora", "20 хвилин", "20分").
const HOUR = 'hours?|hrs?|stunden?|std|horas?|heures?|ore|ora|uur|uren|godzin[ay]?|godz|hodin[ay]?|hod|timer?|timmar|timme|óra|órá(?:ig|t)?|годин[иу]?|год';
const MIN = 'minutes?|mins?|minuten?|minutos?|minuti|minuto|minuty|minut|minuter|minutter|perc(?:ig|et)?|хвилин[иу]?|хв';
const SEC = 'seconds?|secs?|sekunden?|segundos?|secondes?|secondi|seconden|sekund[ay]?|sekunder|másodperc(?:ig|et)?|секунд[иу]?|сек';
// Japanese and Chinese ones, which need no space or word end after them ("20分煮る").
const CJK = '時間|小时|小時|個小時|分钟|分鐘|分間|分|秒';
const UNIT_KIND = (u: string) => (new RegExp(`^(?:${HOUR}|h|時間|小时|小時|個小時)$`, 'iu').test(u) ? 3600 : new RegExp(`^(?:${SEC}|秒)$`, 'iu').test(u) ? 1 : 60);

const AMOUNT = 'g|gr|kg|mg|ml|cl|dl|l|oz|lbs?|tsp|tbsp|cups?|(?:kilo|milli)?gram(?:s|me|mes|m|mi|mo|mos|os|o|i)?|kilos?|(?:milli|centi|d[eé]ci)?lit(?:er|re|ro|ri)s?|cuill[eè]res?|tasses?';
// "1h30", and "1 h 30" unless the 30 has a unit of its own ("1 h 30 min", "1 h 30 g").
const HOUR_MINUTES = new RegExp(`(\\d)(\\s?)h\\2([0-5]\\d)(?![\\d.,/]*\\d|\\p{L}|\\s*[-‐‑–]?\\s*(?:°|%|(?:${MIN}|${SEC}|m|s|${AMOUNT})(?!\\p{L})))`, 'giu');

/** Fractions as decimals ("1 1/2", "1-1/2" and "1½" → "1.5") and "1h30" spelled out, so times read as plain numbers. */
function plainTimes(text: string): string {
	let s = text.replace(/⁄/g, '/');
	for (const [ch, v] of Object.entries(UNICODE_FRACTIONS)) {
		s = s.replace(new RegExp(`(?<![\\d.,/])(\\d{1,2})\\s*[-‐‑]?\\s*${ch}`, 'g'), (_, w) => String(+w + v)).replaceAll(ch, ` ${v}`);
	}
	return s
		.replace(/(?<![\d.,/])(\d{1,2})(?:\s+|\s*[-‐‑]\s*)(\d{1,2})\/([1-9]\d?)(?![\d/])/g, (_, w, n, d) => String(+w + +n / +d))
		.replace(/(?<![\d.,/])(\d{1,2})\/([1-9]\d?)(?![\d/])/g, (_, n, d) => String(+n / +d))
		.replace(HOUR_MINUTES, '$1 h $3 min');
}

/** Pull the first timer out of an instruction, e.g. "simmer for 20 minutes" → 1200, "bake 1 1/2 hours" → 5400. */
export function findTimer(instruction: string): number | null {
	const text = plainTimes(instruction);
	const unit = String.raw`(\d+(?:[.,]\d+)?)(?:\s*[-‐‑]?\s*(?:-|–|to|bis|a|à|tot|do|til|till|és|до|～|~)\s*(\d+(?:[.,]\d+)?))?\s*[-‐‑]?\s*((?:${HOUR}|h|${MIN}|${SEC})(?![\p{L}])|${CJK})`;
	const time = `${unit}(?:\\s*(?:and|und|y|et|e|en|i|a|og|och|és|і|и|,)?\\s*${unit})*`;
	const m = text.match(new RegExp(time, 'iu'));
	if (!m) return null;
	const seconds = (s: string) => {
		let total = 0;
		for (const part of s.matchAll(new RegExp(unit, 'giu'))) total += parseFloat((part[2] ?? part[1]).replace(',', '.')) * UNIT_KIND(part[3]);
		return total;
	};
	// A range with a unit on both sides ("1 h à 2 heures", "45 minutes to 1 hour") counts as its longer end, as "10 to 12 minutes" does.
	const end = text.slice(m.index! + m[0].length).match(new RegExp(`^(?:[-–]|\\s*(?:to|bis|à|tot|do|til|till|до|～|~)\\s*)(${time})`, 'iu'));
	return Math.round(Math.max(seconds(m[0]), end ? seconds(end[1]) : 0)) || null;
}

/** Strip HTML tags and decode the handful of entities recipe sites love. */
export function cleanText(s: unknown): string {
	if (s == null) return '';
	return String(s)
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;|&apos;|&#x27;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
		.replace(/[ \t]+/g, ' ')
		.trim();
}
