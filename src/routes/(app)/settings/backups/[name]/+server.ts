import { error } from '@sveltejs/kit';
import { readFileSync } from 'node:fs';
import { backupPath } from '$lib/server/backups';
import { requireAdmin } from '$lib/server/guards';

export const GET = ({ params, locals }) => {
	requireAdmin(locals);
	const p = backupPath(params.name);
	if (!p) throw error(404);
	return new Response(readFileSync(p), {
		headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${params.name}"` }
	});
};
