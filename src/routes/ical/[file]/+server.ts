import { error } from '@sveltejs/kit';
import { icalOwner, mealPlanFeed } from '$lib/server/ical';

/** Meal plan as an iCalendar feed, opened by calendar apps with the private token in the address. */
export const GET = ({ params, url }) => {
	const owner = icalOwner(params.file.replace(/\.ics$/, ''));
	if (!owner) throw error(404);
	return new Response(mealPlanFeed(owner.householdId, url.origin, owner.locale), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=600' } });
};
