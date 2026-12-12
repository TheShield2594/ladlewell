import type { RecipeDraft } from '$lib/types';
import { findTimer, parseDuration, parseIngredient, parseServings } from '$lib/parse';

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
		const low = l.toLowerCase().replace(/[:#*]/g, '').trim();
		if (/^(ingredients?|you('ll)? need|what you need)$/.test(low)) { mode = 'ing'; continue; }
		if (/^(method|directions?|instructions?|steps|preparation)$/.test(low)) { mode = 'steps'; continue; }
		if (/^(notes?|tips?)$/.test(low)) { mode = 'notes'; continue; }
		const meta = l.match(/^(serves|servings|yield|makes|prep(?: time)?|cook(?:ing)?(?: time)?|total(?: time)?)\s*:?\s*(.+)$/i);
		if (meta && mode !== 'steps') {
			const k = meta[1].toLowerCase();
			if (/serv|yield|makes/.test(k)) servings = parseServings(meta[2]);
			else if (k.startsWith('prep')) prep = parseDuration(meta[2]);
			else if (k.startsWith('cook')) cook = parseDuration(meta[2]);
			else total = parseDuration(meta[2]);
			continue;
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
