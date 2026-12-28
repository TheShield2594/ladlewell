import { error } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { getImport, SOURCE_LABELS } from '$lib/server/importers';
export const load = ({ params, locals }) => {
	const job = getImport(params.id, locals.user!);
	if (!job) throw error(404, translate(locals.locale, 'Import not found'));
	return { job, label: SOURCE_LABELS[job.source] ?? job.source };
};
