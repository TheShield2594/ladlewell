/** Which of a recipe's ingredients a step mentions, by the words of their names, in any alphabet. */

const words = (s: string) => s.normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
/** Written without spaces between words, so a name is looked for as it stands. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** The words of the text asked about last: a step is asked about each of the recipe's ingredients in turn. */
let last = { text: '', words: [] as string[] };
const wordsOf = (text: string) => (last.text === text ? last : (last = { text, words: words(text) })).words;

/** Whether a step's text mentions a food: "olive oil" by either word, "tomatoes" also as "tomato". */
export function mentions(text: string, food: string): boolean {
	const name = food.normalize('NFC').toLowerCase().trim();
	if (UNSPACED.test(name)) return name.split(/[^\p{L}\p{M}ー]+/u).some((w) => w && text.normalize('NFC').toLowerCase().includes(w));
	const inText = wordsOf(text);
	const inName = words(food);
	const long = inName.filter((w) => w.length > 2);
	// Two letters are a food only when its name has nothing longer ("Öl", "Ei", an unsplit "EL Öl"), and then only as
	// a word of their own: "Ei" is no part of "ein", nor is every "de" in a French step an ingredient.
	if (!long.length) return inName.some((w) => w.length === 2 && inText.includes(w));
	return long.some((w) => {
		const stem = w.replace(/(es|s)$/, '');
		return inText.some((x) => x.length > 2 && x.startsWith(stem));
	});
}
