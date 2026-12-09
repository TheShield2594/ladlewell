import { error } from '@sveltejs/kit';
import { readFileSync } from 'node:fs';
import { backupPath } from '$lib/server/backups';

export const GET = ({ params, locals }) => {
	if (!locals.user?.isAdmin) throw error(403);
	const p = backupPath(params.name);
	if (!p) throw error(404);
	return new Response(readFileSync(p), {
		headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${params.name}"` }
	});
};
