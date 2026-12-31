/** Small readers the importers share. */
import { findTimer } from '$lib/parse';
import type { HTMLElement } from 'node-html-parser';
import type { Step } from '$lib/types';

/** The lines of a text, trimmed, without the empty ones. */
export const lines = (s: unknown) => String(s ?? '').split(/\r\n?|\n/).map((l) => l.trim()).filter(Boolean);
/** Names without repeats or empty ones. */
export const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
/** A step with the timer its text mentions. */
export const toStep = (text: string, section: string | null = null): Step => ({ section, text, timerSeconds: findTimer(text) });
/** The elements that aren't inside another of them (given in page order): read each on its own and nothing is read twice. */
export function outermost(els: HTMLElement[]): HTMLElement[] {
	let end = -1;
	return els.filter((el) => {
		if (el.range[0] < end) return false;
		end = el.range[1];
		return true;
	});
}
/** Rows by a key several of them may have. */
export function groupRows<T>(rows: Iterable<T>, keyOf: (row: T) => string): Map<string, T[]> {
	const m = new Map<string, T[]>();
	for (const r of rows) {
		const k = keyOf(r);
		const group = m.get(k);
		if (group) group.push(r);
		else m.set(k, [r]);
	}
	return m;
}
/** The first of the values for each key. */
export function firstBy<T>(values: Iterable<T>, keyOf: (v: T) => string): Map<string, T> {
	const m = new Map<string, T>();
	for (const v of values) {
		const k = keyOf(v);
		if (!m.has(k)) m.set(k, v);
	}
	return m;
}
/** Text without the `ch`s and spaces it ends with. */
export function trimEndOf(s: string, ch: string): string {
	let end = s.length;
	while (end > 0 && (s[end - 1] === ch || !s[end - 1].trim())) end--;
	return s.slice(0, end);
}
