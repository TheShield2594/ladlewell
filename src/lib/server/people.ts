import { all, get } from './db';
import type { ListQuery } from './recipes';
import { recipeWhere } from './recipe-filter';

type Viewer = { id: string; isAdmin: boolean; householdId: string };
export type Person = { id: string; name: string; username: string };

/**
 * Someone whose favorites and ratings the viewer may see: a member of their own household (admins: anyone),
 * found by user name (case ignored) or id.
 */
export function visiblePerson(viewer: Viewer, who: string): Person | null {
	const p = get<Person & { household_id: string }>('SELECT id, name, username, household_id FROM users WHERE username = ? OR id = ?', who.trim(), who.trim());
	if (!p || (!viewer.isAdmin && p.household_id !== viewer.householdId)) return null;
	return { id: p.id, name: p.name, username: p.username };
}

/** The other members of the viewer's household, for "whose favorites". */
export const householdPeople = (viewer: Viewer) =>
	all<Person>('SELECT id, name, username FROM users WHERE household_id = ? AND id != ? AND username IS NOT NULL ORDER BY name COLLATE NOCASE', viewer.householdId, viewer.id);

/**
 * Turns the URL's favorites=<user name> into whose favorites and ratings to show. Someone the viewer may not see
 * matches no recipes, so the answer is the same as for a person with no favorites.
 */
export function resolveFavorites<Q extends ListQuery & { favoritesOf?: string | null }>(q: Q, viewer: Viewer): Q & { person: Person | null } {
	if (!q.favorites || !q.favoritesOf) return { ...q, favoritesOf: null, person: null };
	const person = visiblePerson(viewer, q.favoritesOf);
	if (!person) return { ...q, favoritesOf: null, ids: [], person: null };
	return { ...q, favoritesOf: person.id, ratingsOf: person.id, person };
}

/** A person's ratings and favorites, of the recipes the viewer's household may see: for GET /api/users/{name}/ratings. */
export const ratingsOf = (userId: string, viewerHousehold: string, visible = recipeWhere({ visibleTo: viewerHousehold })) =>
	all<{ recipeId: string; slug: string; name: string; rating: number | null; favorite: number }>(
		`SELECT r.id AS recipeId, r.slug, r.name, ur.rating, ur.favorite FROM user_recipes ur JOIN recipes r ON r.id = ur.recipe_id
		 WHERE ur.user_id = ? AND (ur.favorite = 1 OR ur.rating > 0) AND ${visible.sql} ORDER BY r.name COLLATE NOCASE`,
		userId, ...visible.params
	).map((x) => ({ ...x, favorite: !!x.favorite }));
