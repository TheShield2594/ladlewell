import { error, json } from '@sveltejs/kit';
import { listRecipes } from '$lib/server/recipes';
import { visiblePerson } from '$lib/server/people';

/** A household member's favorite recipes, with their ratings. Admins can ask about anyone. */
export const GET = ({ params, url, locals }) => {
	const person = visiblePerson(locals.user!, params.username);
	if (!person) throw error(404, 'No such person in your household');
	const p = url.searchParams;
	return json({
		user: { name: person.name, username: person.username },
		...listRecipes(locals.user!.id, {
			favorites: true, favoritesOf: person.id, ratingsOf: person.id, sort: 'name',
			limit: Math.min(Number(p.get('limit') ?? 60) || 60, 200), offset: Number(p.get('offset') ?? 0) || 0
		})
	});
};
