import { all, get } from './db';
import type { RecipeWhere } from './recipe-filter';

/**
 * Close matches for a search that found nothing: each word typed is swapped for the nearest spellings the
 * recipes themselves use, so "zuchini" finds zucchini and "creme brulee" finds crème brûlée.
 */

const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const wordsOf = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** How many slips to forgive: none in short words, where one letter makes another word. */
const slips = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : 2);

/** Letters added, dropped, changed or swapped with their neighbour between two words, giving up past `max`. */
export function distance(a: string, b: string, max = Infinity): number {
	if (Math.abs(a.length - b.length) > max) return max + 1;
	let before: number[] = [];
	let last = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
		}
		if (Math.min(...row) > max) return max + 1;
		before = last;
		last = row;
	}
	return last[b.length];
}

/** The spellings in `vocabulary` (plain form → as written) that a typed word may have meant; none when nothing is close. */
export function spellings(typed: string, vocabulary: Map<string, Set<string>>): string[] {
	const word = plain(typed);
	const max = slips(word.length);
	let best = max + 1;
	let found: string[] = [];
	const consider = (d: number, written: Iterable<string>) => {
		if (d > max || d > best) return;
		if (d < best) found = [];
		best = d;
		found.push(...written);
	};
	for (const [v, written] of vocabulary) consider(v.includes(word) ? 0 : distance(word, v, max), written);
	// Still being typed: "zuchi" is the start of a word, not the whole of one.
	if (!found.length && word.length >= 5) for (const [v, written] of vocabulary) if (v.length > word.length) consider(Math.min(distance(word, v.slice(0, word.length), 1), distance(word, v.slice(0, word.length + 1), 1)), written);
	return [...new Set(found)].slice(0, 12);
}

/** The last few vocabularies, until anything in the database changes. */
const recent = new Map<string, Map<string, Set<string>>>();
let recentAt = -1;

/** The words of the recipes that match `where`: everything the search itself looks through. */
function vocabularyOf(where: RecipeWhere): Map<string, Set<string>> {
	const at = get<{ n: number }>('SELECT total_changes() AS n')!.n;
	if (at !== recentAt) recent.clear();
	recentAt = at;
	const key = JSON.stringify([where.sql, where.params]);
	const kept = recent.get(key) ?? readVocabulary(where);
	if (recent.size >= 5) recent.delete(recent.keys().next().value!);
	recent.set(key, kept);
	return kept;
}

function readVocabulary({ sql, params }: RecipeWhere): Map<string, Set<string>> {
	const texts = all<{ t: string }>(
		`WITH seen AS (SELECT r.id, r.name, r.description FROM recipes r WHERE ${sql})
		 SELECT name AS t FROM seen
		 UNION SELECT description FROM seen WHERE description IS NOT NULL
		 UNION SELECT i.food FROM recipe_ingredients i JOIN seen ON seen.id = i.recipe_id WHERE i.food IS NOT NULL
		 UNION SELECT i.note FROM recipe_ingredients i JOIN seen ON seen.id = i.recipe_id WHERE i.note IS NOT NULL
		 UNION SELECT t.name FROM recipe_terms rt JOIN seen ON seen.id = rt.recipe_id JOIN terms t ON t.id = rt.term_id`,
		...params
	);
	const out = new Map<string, Set<string>>();
	for (const { t } of texts)
		for (const w of wordsOf(t)) {
			const k = plain(w);
			const written = out.get(k);
			if (written) written.add(w);
			else out.set(k, new Set([w]));
		}
	return out;
}

/** For each word typed, the spellings to look for; null when some word is close to nothing. */
export function closeWords(q: string, where: RecipeWhere): string[][] | null {
	const typed = [...new Set(wordsOf(q))];
	// "mac n cheese": letters on their own say little beside real words.
	const words = (typed.some((w) => w.length > 2) ? typed.filter((w) => w.length > 2 || !/^[\p{Script=Latin}\p{Script=Cyrillic}]+$/u.test(w)) : typed).slice(0, 8);
	if (!words.length) return null;
	const vocabulary = vocabularyOf(where);
	const groups = words.map((w) => spellings(w, vocabulary));
	return groups.every((g) => g.length) ? groups : null;
}
