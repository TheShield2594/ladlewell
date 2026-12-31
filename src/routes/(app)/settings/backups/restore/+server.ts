import { currentUser } from '$lib/server/auth';
import { json } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { stageRestore } from '$lib/server/backups';
import { requireAdmin } from '$lib/server/guards';

/** The backup zip as the whole request body, written to disk as it arrives: a form upload would have to fit in memory. */
export const PUT = async ({ request, locals, cookies }) => {
	requireAdmin(locals);
	if (!request.body) return json({ error: translate(locals.locale, 'Choose a backup zip.') }, { status: 400 });
	const wrong = await stageRestore(request.body, locals.user!.id, () => !!currentUser(request, cookies)?.isAdmin);
	return wrong ? json({ error: wrong }, { status: 400 }) : json({ staged: true });
};
