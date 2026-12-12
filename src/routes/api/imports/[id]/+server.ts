import { error, json } from '@sveltejs/kit';
import { getImport } from '$lib/server/importers';
export const GET = ({ params }) => {
	const job = getImport(params.id);
	if (!job) throw error(404);
	return json(job);
};
