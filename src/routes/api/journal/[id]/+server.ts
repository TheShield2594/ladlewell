import { error } from '@sveltejs/kit';
import { deleteEntry, updateEntry } from '$lib/server/journal';
import { dayField, readBody, textField } from '$lib/server/api-body';

/** PUT {"body": "…", "day": "2026-12-24"}: change an entry of yours (admins: anyone's). Fields you leave out keep their values. */
export const PUT = async ({ params, request, locals }) => {
	const b = await readBody(request);
	// Not saying which: whether an entry exists is the business of those who may change it.
	if (!updateEntry(params.id, locals.user!, { body: textField(b, 'body'), day: dayField(b, 'day') })) throw error(404);
	return new Response(null, { status: 204 });
};
export const PATCH = PUT;

export const DELETE = ({ params, locals }) => {
	if (!deleteEntry(params.id, locals.user!)) throw error(404);
	return new Response(null, { status: 204 });
};
