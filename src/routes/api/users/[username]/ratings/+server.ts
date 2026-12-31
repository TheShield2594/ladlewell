import { error, json } from '@sveltejs/kit';
import { ratingsOf, visiblePerson } from '$lib/server/people';

/** A household member's ratings and favorites. Admins can ask about anyone. */
export const GET = ({ params, locals }) => {
	const person = visiblePerson(locals.user!, params.username);
	if (!person) throw error(404, 'No such person in your household');
	return json({ user: { name: person.name, username: person.username }, items: ratingsOf(person.id, locals.user!.householdId) });
};
