/** The meal plan as a private iCalendar feed: each person can turn on a secret link that calendar apps subscribe to. */
import { all, get, run } from './db';
import { VISIBLE_TO } from './recipe-filter';
import { randomToken, siteSettings } from './settings';
import { translate } from '$lib/i18n/core';

/** The person's calendar link token, or null when they haven't turned it on. */
export const icalToken = (userId: string) => get<{ t: string | null }>('SELECT ical_token AS t FROM users WHERE id = ?', userId)?.t ?? null;

/** A new link (the old one stops working). */
export function rotateIcalToken(userId: string): string {
	const token = randomToken(18);
	run('UPDATE users SET ical_token = ? WHERE id = ?', token, userId);
	return token;
}

export const clearIcalToken = (userId: string) => run('UPDATE users SET ical_token = NULL WHERE id = ?', userId);

/** The household whose plan a link shows (its owner's, as it is now) and the language they picked. */
export const icalOwner = (token: string) =>
	(token && get<{ householdId: string; locale: string | null }>('SELECT household_id AS householdId, locale FROM users WHERE ical_token = ?', token)) || null;

/** Text for a line. A control character would end the line there for some readers, and start one of its own. */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|[\r\n\u2028\u2029]/g, '\\n').replace(/\p{Cc}/gu, '');
/** A line in pieces of at most 75 bytes, as the format asks, never cut inside a character. */
function fold(line: string): string {
	let out = '';
	let size = 0;
	for (const c of line) {
		const n = Buffer.byteLength(c);
		if (size + n > 75) {
			out += '\r\n ';
			size = 1;
		}
		out += c;
		size += n;
	}
	return out;
}
const TIMES: Record<string, [number, number]> = { breakfast: [8, 30], lunch: [12, 45], dinner: [18, 60], side: [18, 60], dessert: [19, 30], snack: [15, 15], drink: [17, 15] };

/** The household's plan from 60 days back, as an iCalendar document. `origin` makes the recipe links; `locale` is the language of its words. */
export function mealPlanFeed(householdId: string, origin: string, locale: string | null = null): string {
	const t = (key: string, params?: Record<string, string | number>) => translate(locale, key, params);
	const meals: Record<string, string> = { breakfast: t('Breakfast'), lunch: t('Lunch'), dinner: t('Dinner'), side: t('Side'), dessert: t('Dessert'), snack: t('Snack'), drink: t('Drink') };
	const rows = all<{ id: string; date: string; meal: string; title: string; note: string; name: string | null; slug: string | null; minutes: number | null }>(
		`SELECT m.id, m.date, m.meal, m.title, m.note, r.name, r.slug, coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes) AS minutes
		 FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id AND ${VISIBLE_TO('m.household_id')} WHERE m.household_id = ? AND m.date >= date('now', '-60 days') AND (m.recipe_id IS NULL OR (r.id IS NOT NULL AND r.deleted_at IS NULL)) ORDER BY m.date`,
		householdId
	);
	const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
	const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ladlewell//Meal plan//EN', 'CALSCALE:GREGORIAN', fold(`X-WR-CALNAME:${esc(t('{site} meal plan', { site: siteSettings().name }))}`), 'REFRESH-INTERVAL;VALUE=DURATION:PT6H'];
	for (const r of rows) {
		const [h, dur] = TIMES[r.meal] ?? [18, 60];
		const d = r.date.replace(/-/g, '');
		const start = `${d}T${String(h).padStart(2, '0')}0000`;
		const endT = new Date(Date.UTC(2000, 0, 1, h, dur));
		const end = `${d}T${String(endT.getUTCHours()).padStart(2, '0')}${String(endT.getUTCMinutes()).padStart(2, '0')}00`;
		const link = r.slug ? `${origin}/r/${r.slug}` : '';
		lines.push(
			'BEGIN:VEVENT', `UID:${r.id}@ladlewell`, `DTSTAMP:${stamp}`, `DTSTART:${start}`, `DTEND:${end}`,
			fold(`SUMMARY:${esc(`${meals[r.meal] ?? r.meal}: ${r.name ?? r.title}`)}`),
			...(r.note || r.minutes ? [fold(`DESCRIPTION:${esc([r.note, r.minutes ? t('Ready in {n} min', { n: r.minutes }) : ''].filter(Boolean).join('\n'))}`)] : []),
			...(link ? [fold(`URL:${link}`)] : []),
			'END:VEVENT'
		);
	}
	lines.push('END:VCALENDAR');
	return lines.join('\r\n') + '\r\n';
}
