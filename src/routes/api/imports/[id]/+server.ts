import { error, json } from '@sveltejs/kit';
import { getImport } from '$lib/server/importers';
export const GET = ({ params, locals }) => {
	const job = getImport(params.id, locals.user!);
	if (!job) throw error(404);
	return json(job);
};
