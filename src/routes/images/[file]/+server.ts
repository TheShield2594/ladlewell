import { error } from '@sveltejs/kit';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { IMAGE_DIR } from '$lib/server/db';
import { MIME } from '$lib/server/images';

export const GET = ({ params }) => {
	const f = params.file;
	if (!/^[\w-]+\.(jpg|png|webp|gif|avif)$/.test(f)) throw error(404);
	const p = join(IMAGE_DIR, f);
	if (!existsSync(p)) throw error(404);
	return new Response(readFileSync(p), {
		headers: { 'content-type': MIME[f.split('.').pop()!], 'cache-control': 'public, max-age=31536000, immutable' }
	});
};
