import { isoDate } from './format';

/** The last day a use-by date counts as soon, from today (YYYY-MM-DD): the pantry marks it, and recipe ideas use it up first. */
export function soonUntil(today: string): string {
	const d = new Date(today + 'T12:00:00');
	d.setDate(d.getDate() + 4);
	return isoDate(d);
}
