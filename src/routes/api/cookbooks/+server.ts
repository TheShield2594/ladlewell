import { json } from '@sveltejs/kit';
import { cookbooks } from '$lib/server/cookbooks';
import { saveCookbookBody } from '$lib/server/api-cookbook';
import { readBody } from '$lib/server/api-body';

export const GET = ({ locals }) => json(cookbooks(locals.user!));

/** POST {"name": "Weeknights", "description": "…", "filter": {"tags": ["quick"], "maxMinutes": 30}, "householdId": null, "public": false} */
export const POST = async ({ request, locals }) => json(saveCookbookBody(await readBody(request), locals.user!), { status: 201 });
