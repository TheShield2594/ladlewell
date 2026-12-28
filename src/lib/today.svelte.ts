import { onMount } from 'svelte';
import { isoDate } from './format';

/**
 * Today where the reader is. The page first renders with the server's day, so both sides agree; the browser then
 * puts in its own, and again when the page comes back on screen, as one left open overnight has a new day.
 * Call it while a component is being set up.
 */
export function localToday(server: string) {
	let day = $state(server);
	onMount(() => {
		const read = () => { if (document.visibilityState !== 'hidden') day = isoDate(new Date()); };
		read();
		document.addEventListener('visibilitychange', read);
		return () => document.removeEventListener('visibilitychange', read);
	});
	return { get value() { return day; } };
}

/** The day a stored (UTC) time falls on for the reader. */
export const localDay = (at: string) => isoDate(new Date(at.replace(' ', 'T') + 'Z'));

/** Minutes from the reader's clock to UTC at midday of a day, as getTimezoneOffset gives it (summer time included). */
export const dayOffset = (day: string) => {
	const minutes = new Date(day + 'T12:00:00').getTimezoneOffset();
	return Number.isNaN(minutes) ? new Date().getTimezoneOffset() : minutes;
};
