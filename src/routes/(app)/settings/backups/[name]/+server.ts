import { error } from '@sveltejs/kit';
import { createReadStream, statSync } from 'node:fs';
import { Readable } from 'node:stream';
import { backupPath } from '$lib/server/backups';
import { requireAdmin } from '$lib/server/guards';

export const GET = ({ params, locals }) => {
	requireAdmin(locals);
	const p = backupPath(params.name);
	if (!p) throw error(404);
	return new Response(Readable.toWeb(createReadStream(p)) as ReadableStream, {
		headers: { 'content-type': 'application/zip', 'content-length': String(statSync(p).size), 'content-disposition': `attachment; filename="${params.name}"`, 'cache-control': 'private, no-store' }
	});
};
