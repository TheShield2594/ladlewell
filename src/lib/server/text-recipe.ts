import type { RecipeDraft } from '$lib/types';
import { findTimer, parseDuration, parseIngredient, parseServings } from '$lib/parse';

/** Headings people write above the parts of a recipe, in the languages Ladlewell speaks. */
const INGREDIENTS =
	"ingredients?|you(?:'ll|’ll)? need|what you need|zutaten|ingrédients?|ingredientes|ingredienti|ingrediënten|benodigdheden|ingredienser|składniki|hozzávalók|ingredience|suroviny|інгредієнти|ингредиенты|材料|用料|食材";
const STEPS =
	'method|directions?|instructions?|steps|preparation|zubereitung|anleitung|préparation|étapes|instrucciones|preparación|elaboración|pasos|preparazione|procedimento|istruzioni|preparação|modo de preparo|modo de preparação|preparo|bereiding|bereidingswijze|werkwijze|fremgangsmåde|fremgangsmåte|sådan gør du|slik gjør du|tillagning|gör så här|instruktioner|przygotowanie|sposób przygotowania|wykonanie|elkészítés|postup|příprava|приготування|спосіб приготування|приготовление|作り方|手順|做法|步骤|步驟';
const NOTES =
	'notes?|tips?|notizen?|tipps?|hinweise?|anmerkung(?:en)?|conseils?|astuces?|remarques?|notas?|consejos?|consigli|dicas?|opmerkingen|noter|notater|anteckningar|uwagi|wskazówki|megjegyzés(?:ek)?|poznámk[ay]|tipy|поради|примітки|メモ|コツ|小贴士|笔记';
const FOR = 'for|serves|makes|für|pour|para|per|voor|til|till|för|dla|pro|pre|на|для';
const PEOPLE = 'servings?|people|portionen|personen|portions|personnes|parts|porciones|raciones|personas|porzioni|persone|porções|pessoas|porties|personer|portioner|porsjoner|porcje|porcji|osoby|osób|adag|fő|porce|porcí|порції|порцій|人分|人份';
// "Zutaten", and "Zutaten für 4 Personen" or "Ingredients (serves 4)", but not "Ingredients: 2 eggs"
const INGREDIENTS_LINE = new RegExp(`^(?:${INGREDIENTS})(?:(?:\\s*[(（]\\s*(?:(?:${FOR})\\s+)?|\\s+(?:${FOR})\\s+)(?:ca\\.?\\s*)?(\\d+)[^\\d()（）]*[)）]?)?$`, 'u');
const STEPS_LINE = new RegExp(`^(?:${STEPS})$`, 'u');
const NOTES_LINE = new RegExp(`^(?:${NOTES})$`, 'u');
const SERVINGS_LINE = new RegExp(`^(?:(?:${FOR})\\s+)?(\\d+)\\s*(?:${PEOPLE})$`, 'u');
const META_LINE = /^(serves|servings?|yields?|makes|portionen|portions|porciones|porzioni|porções|porties|portioner|prep(?: time)?|cook(?:ing)?(?: time)?|total(?: time)?)(\s*[:：]\s*|\s+)(\S[\s\S]*)$/i;

const headingText = (l: string) => l.normalize('NFC').toLowerCase().replace(/[:：#*_]/g, '').trim();
export const isIngredientsHeading = (l: string) => INGREDIENTS_LINE.test(headingText(l));

/** Turn a pasted blob (from a note, an email, a PDF) into a draft. Heuristic, meant to be reviewed. */
export function parseRecipeText(text: string): RecipeDraft {
	const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim());
	const nonEmpty = lines.filter(Boolean);
	const name = nonEmpty[0]?.replace(/^#+\s*/, '') ?? 'Pasted recipe';
	let mode: 'intro' | 'ing' | 'steps' | 'notes' = 'intro';
	const intro: string[] = [];
	const ing: string[] = [];
	const steps: string[] = [];
	const notes: string[] = [];
	let servings: number | null = null;
	let prep: number | null = null;
	let cook: number | null = null;
	let total: number | null = null;
	for (const l of lines.slice(lines.indexOf(nonEmpty[0]) + 1)) {
		const low = headingText(l);
		const heading = low.match(INGREDIENTS_LINE);
		if (heading) { mode = 'ing'; servings ??= parseServings(heading[1]); continue; }
		if (STEPS_LINE.test(low)) { mode = 'steps'; continue; }
		if (NOTES_LINE.test(low)) { mode = 'notes'; continue; }
		const serves = mode === 'intro' && low.match(SERVINGS_LINE);
		if (serves) { servings = parseServings(serves[1]); continue; }
		const meta = mode === 'steps' ? null : l.match(META_LINE);
		if (meta) {
			const k = meta[1].toLowerCase();
			const time = /^(prep|cook|total)/.test(k);
			const n = time ? parseDuration(meta[3]) : parseServings(meta[3]);
			// "Cooking spray" and "Total Greek yogurt" are ingredients: only a time or a number makes it one of these.
			if (n != null) {
				if (!time) servings = n;
				else if (k.startsWith('prep')) prep = n;
				else if (k.startsWith('cook')) cook = n;
				else total = n;
				continue;
			}
			if (k.endsWith('time') && meta[2].trim()) continue;
		}
		if (mode === 'intro' && /^[-•*▢]?\s*[\d½¼¾⅓⅔]/.test(l) && !/^\d+[.)]\s+\w{4,}/.test(l)) mode = 'ing';
		if (mode === 'ing' && /^\d+[.)]\s/.test(l) && l.split(' ').length > 6) mode = 'steps';
		if (!l) { if (mode === 'steps') steps.push(''); continue; }
		({ intro, ing, steps, notes })[mode === 'ing' ? 'ing' : mode].push(l);
	}
	const stepBlocks = steps.join('\n').split(/\n\s*\n|\n(?=\d+[.)]\s)/).map((s) => s.replace(/^\d+[.)]\s*/, '').replace(/\n/g, ' ').trim()).filter(Boolean);
	return {
		name,
		description: intro.join(' '),
		servings, prepMinutes: prep, cookMinutes: cook, totalMinutes: total,
		ingredients: (() => {
			let section: string | null = null;
			return ing.flatMap((l) => {
				if (/^#+\s|^[^\d].{0,40}:$/.test(l)) { section = l.replace(/^#+\s*|:$/g, ''); return []; }
				return [{ ...parseIngredient(l), section }];
			});
		})(),
		steps: stepBlocks.map((t) => ({ text: t, timerSeconds: findTimer(t) })),
		notes: notes.length ? [{ title: '', text: notes.join('\n') }] : []
	};
}
