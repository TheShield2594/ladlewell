import { cookbooks } from '$lib/server/cookbooks';
import { trashCount } from '$lib/server/recipes';

export const load = ({ locals }) => ({
	cookbooks: cookbooks(locals.user!).map((c) => ({ slug: c.slug, name: c.name })),
	trashCount: trashCount(locals.user!.householdId)
});
