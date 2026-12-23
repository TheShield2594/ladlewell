import { isRealDay, isoDate } from './format';

export const REPEATS = ['daily', 'weekly', 'biweekly', 'monthly'] as const;
export type Repeat = (typeof REPEATS)[number];
export const isRepeat = (v: unknown): v is Repeat => (REPEATS as readonly unknown[]).includes(v);

/** The furthest a repeat reaches, so a mistyped year can't fill the plan. */
export const MAX_REPEAT_DAYS = 366;

/** Every day a meal falls on, the first included, up to and including `until`. */
export function repeatDates(start: string, repeat: Repeat, until: string): string[] {
	if (!isRealDay(start)) return [start];
	const first = new Date(start + 'T12:00:00');
	const limit = new Date(first);
	limit.setDate(limit.getDate() + MAX_REPEAT_DAYS);
	const end = isRealDay(until) && until < isoDate(limit) ? until : isoDate(limit);
	const out = [start];
	for (let n = 1; n <= MAX_REPEAT_DAYS; n++) {
		const d = new Date(first);
		if (repeat === 'monthly') {
			// The 31st falls on the last day of shorter months.
			d.setDate(1);
			d.setMonth(first.getMonth() + n);
			d.setDate(Math.min(first.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
		} else d.setDate(first.getDate() + n * (repeat === 'daily' ? 1 : repeat === 'weekly' ? 7 : 14));
		const iso = isoDate(d);
		if (iso > end) break;
		out.push(iso);
	}
	return out;
}

/** A sensible last day to offer: a week of breakfasts, a month of Friday pizzas, half a year of monthly roasts. */
export function defaultUntil(start: string, repeat: Repeat): string {
	const d = new Date(start + 'T12:00:00');
	d.setDate(d.getDate() + ({ daily: 6, weekly: 28, biweekly: 56, monthly: 183 })[repeat]);
	return isoDate(d);
}
