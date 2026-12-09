/** Text ⇄ structure for the editor: one ingredient per line, "## Section" or "Section:" headers. */
import type { Ingredient, Step } from './types';
import { ingredientText } from './format';
import { findTimer, parseIngredient } from './parse';

const header = (l: string) => {
	const m = l.match(/^#{1,3}\s*(.+)$/) ?? l.match(/^([^\d].{0,48}):$/);
	return m ? m[1].trim() : null;
};

/** Sub-recipes are written as [[Recipe name]] inside the line. */
function lineOf(i: Ingredient): string {
	const t = ingredientText(i);
	if (!i.refName) return t;
	return t.includes(i.refName) ? t.replace(i.refName, `[[${i.refName}]]`) : `${t} [[${i.refName}]]`;
}

export function ingredientsToText(list: Ingredient[]): string {
	let section: string | null = null;
	const out: string[] = [];
	for (const i of list) {
		if ((i.section ?? null) !== section) {
			section = i.section ?? null;
			if (section) out.push((out.length ? '\n' : '') + `## ${section}`);
		}
		const t = lineOf(i);
		if (t) out.push(t);
	}
	return out.join('\n');
}

export function textToIngredients(text: string, previous: Ingredient[] = []): Ingredient[] {
	const byText = new Map(previous.map((p) => [lineOf(p), p]));
	let section: string | null = null;
	const out: Ingredient[] = [];
	for (const raw of text.split('\n')) {
		const l = raw.trim();
		if (!l) continue;
		const h = header(l);
		if (h) { section = h; continue; }
		const kept = byText.get(l);
		if (kept) { out.push({ ...kept, section }); continue; }
		const ref = l.match(/\[\[([^\]]+)\]\]/)?.[1]?.trim();
		const parsed = parseIngredient(l.replace(/\[\[([^\]]+)\]\]/, '$1').replace(/\s+/g, ' ').trim());
		out.push({ ...parsed, section, ...(ref ? { refName: ref, refSlug: null } : {}) });
	}
	return out;
}

export function stepsToText(list: Step[]): string {
	let section: string | null = null;
	const out: string[] = [];
	for (const s of list) {
		if ((s.section ?? null) !== section) {
			section = s.section ?? null;
			if (section) out.push(`## ${section}`);
		}
		out.push(s.text);
	}
	return out.join('\n\n');
}

export function textToSteps(text: string, previous: Step[] = []): Step[] {
	const timers = new Map(previous.map((p) => [p.text.trim(), p.timerSeconds]));
	let section: string | null = null;
	const out: Step[] = [];
	for (const block of text.split(/\n\s*\n|\n(?=\s*\d+[.)]\s)/)) {
		const lines = block.trim().split('\n');
		if (lines.length && /^#{1,3}\s/.test(lines[0].trim())) {
			section = lines.shift()!.replace(/^#+\s*/, '').trim();
		}
		const t = lines.join('\n').trim().replace(/^\d+[.)]\s*/, '');
		if (!t) continue;
		out.push({ section, text: t, timerSeconds: timers.get(t) ?? findTimer(t) });
	}
	return out;
}
