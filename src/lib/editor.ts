/** Text ⇄ structure for the editor: one ingredient per line, "## Section" or "Section:" headers. */
import type { Ingredient, Step } from './types';
import { ingredientText, singularUnit } from './format';
import { findTimer, parseIngredient } from './parse';

const header = (l: string) => {
	const m = l.match(/^#{1,3}\s*(\S[\s\S]*)$/) ?? l.match(/^([^\d].{0,48}):$/);
	return m ? m[1].trim() : null;
};

/** Sub-recipes are written as [[Recipe name]] inside the line. */
function lineOf(i: Ingredient): string {
	// Written with the unit's own name, not a display abbreviation, so an edited line reads back the same.
	const t = ingredientText({ ...i, meta: undefined });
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

/** How much of another recipe an edited line uses, where someone had said: twice the amount is twice as much of it. */
function shareAfter(was: Ingredient | undefined, now: Ingredient): Pick<Ingredient, 'refShare'> {
	if (!was?.refShare || singularUnit(was.unit ?? '') !== singularUnit(now.unit ?? '')) return {};
	if ((was.quantity ?? null) === (now.quantity ?? null)) return { refShare: was.refShare };
	return was.quantity && now.quantity ? { refShare: (was.refShare * now.quantity) / was.quantity } : {};
}

/** One ingredient line, with the recipe it links to, if any. */
export function lineToIngredient(l: string): Ingredient {
	const ref = l.match(/\[\[([^[\]]{1,500})\]\]/)?.[1]?.trim();
	const parsed = parseIngredient(l.replace(/\[\[([^[\]]{1,500})\]\]/, '$1').replace(/\s+/g, ' ').trim());
	return ref ? { ...parsed, refName: ref, refSlug: null } : parsed;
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
		const now = lineToIngredient(l);
		out.push({ ...now, section, ...(now.refName ? shareAfter(previous.find((p) => p.refName === now.refName), now) : {}) });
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

/**
 * Carry manual ingredient links across an edit: a link follows its ingredient line
 * (or, failing that, its food) to wherever that line is now.
 */
export function relink(steps: Step[], previous: Step[], before: Ingredient[], after: Ingredient[]): Step[] {
	const links = new Map(previous.filter((p) => p.ingredients).map((p) => [p.text.trim(), p.ingredients!]));
	if (!links.size) return steps;
	const byLine = new Map<string, number>();
	const byFood = new Map<string, number>();
	after.forEach((i, n) => {
		if (!byLine.has(lineOf(i))) byLine.set(lineOf(i), n);
		const f = i.food?.trim().toLowerCase();
		if (f && !byFood.has(f)) byFood.set(f, n);
	});
	const move = (old: number) => {
		const i = before[old];
		if (!i) return undefined;
		return byLine.get(lineOf(i)) ?? (i.food ? byFood.get(i.food.trim().toLowerCase()) : undefined);
	};
	return steps.map((s) => {
		const was = links.get(s.text.trim());
		if (!was) return s;
		const now = [...new Set(was.map(move).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
		return { ...s, ingredients: now };
	});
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
