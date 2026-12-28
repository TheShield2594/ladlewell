import { error, json } from '@sveltejs/kit';
import { recipeFor } from '$lib/server/recipe-access';
import { addEntry, journalJson, markMade, recipeJournal } from '$lib/server/journal';
import { dayField, readBody, textField } from '$lib/server/api-body';

/** A recipe's latest 50 journal entries. */
export const GET = ({ params, locals }) => {
	const r = recipeFor(locals, params.slug);
	return json(recipeJournal(r.id, locals.user!, { madeOnly: !!r.settings.disableComments }).map(journalJson));
};

/** POST {"kind": "made", "body": "Less salt next time", "day": "2026-12-24"}: log that you made it, or leave a comment ("kind": "comment"). */
export const POST = async ({ params, request, locals }) => {
	const r = recipeFor(locals, params.slug);
	const b = await readBody(request);
	const kind = b.kind ?? 'made';
	const body = (textField(b, 'body') ?? '').slice(0, 4000);
	const day = dayField(b, 'day');
	let id: string;
	if (kind === 'made') id = markMade(r, locals.user!, { body, day });
	else if (kind === 'comment') {
		if (r.settings.disableComments) throw error(403, 'Comments are turned off for this recipe');
		if (!body) throw error(400, 'body is required');
		id = addEntry(r.id, locals.user!.id, 'comment', locals.user!.name, body, { day });
	} else throw error(400, 'kind is made or comment');
	return json({ id }, { status: 201 });
};
