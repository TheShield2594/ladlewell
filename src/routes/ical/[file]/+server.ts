import { error } from '@sveltejs/kit';
import { householdForIcalToken, mealPlanFeed } from '$lib/server/ical';

/** Meal plan as an iCalendar feed, opened by calendar apps with the private token in the address. */
export const GET = ({ params, url }) => {
	const hid = householdForIcalToken(params.file.replace(/\.ics$/, ''));
	if (!hid) throw error(404);
	return new Response(mealPlanFeed(hid, url.origin), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=600' } });
};
