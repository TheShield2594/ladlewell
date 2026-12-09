import { error } from '@sveltejs/kit';
import { getImport, SOURCE_LABELS } from '$lib/server/importers';
export const load = ({ params }) => {
	const job = getImport(params.id);
	if (!job) throw error(404, 'Import not found');
	return { job, label: SOURCE_LABELS[job.source] ?? job.source };
};
