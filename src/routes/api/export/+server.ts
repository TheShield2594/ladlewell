import { error } from '@sveltejs/kit';
import { exportAll } from '$lib/server/export';
import { slots } from '$lib/server/limiter';
import { translate } from '$lib/i18n/core';

/** Each writes a copy of the library to the data disk until it has been sent. */
const exporting = slots(2);

export const GET = async ({ locals, url }) => {
	const ids = url.searchParams.get('ids')?.split(',').filter(Boolean);
	const slot = exporting.start(locals.user!.id);
	if (!slot) throw error(429, translate(locals.locale, 'One is already being made. Try again when it’s done.'));
	const { stream, size } = await exportAll(locals.user!.id, ids?.length ? ids : undefined, locals.user!.householdId, slot.finished).catch((e) => {
		slot.finished();
		throw e;
	});
	slot.worked();
	return new Response(stream, {
		headers: {
			'content-type': 'application/zip', 'content-length': String(size),
			'content-disposition': `attachment; filename="ladlewell-${new Date().toISOString().slice(0, 10)}.zip"`
		}
	});
};
