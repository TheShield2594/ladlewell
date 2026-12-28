import { json } from '@sveltejs/kit';
import { listRecipeFoods } from '$lib/server/recipes';

/** The foods the library's recipes use, for its food filter. */
export const GET = ({ locals }) => json(listRecipeFoods(locals.user!.householdId));
