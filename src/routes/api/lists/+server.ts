import { json } from '@sveltejs/kit';
import { lists } from '$lib/server/shopping';

export const GET = ({ locals }) => json(lists(locals.user!.householdId));
