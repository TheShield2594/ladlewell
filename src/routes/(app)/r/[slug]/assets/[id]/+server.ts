import { error } from '@sveltejs/kit';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { get } from '$lib/server/db';
import { ASSET_DIR } from '$lib/server/images';

export const GET = ({ params, url }) => {
	const a = get<{ name: string; file: string; mime: string }>(
		'SELECT a.name, a.file, a.mime FROM recipe_assets a JOIN recipes r ON r.id = a.recipe_id WHERE a.id = ? AND (r.slug = ? OR r.id = ?)',
		params.id, params.slug, params.slug
	);
	const p = a && join(ASSET_DIR, a.file);
	if (!a || !p || !existsSync(p)) throw error(404);
	// Only images, PDFs, audio and video open inline; everything else downloads, so an uploaded page can't run in our origin.
	const inline = url.searchParams.has('view') && /^(image\/(png|jpeg|webp|gif)|application\/pdf|video\/|audio\/)/.test(a.mime);
	return new Response(readFileSync(p), {
		headers: {
			'content-type': inline ? a.mime : 'application/octet-stream',
			'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
			'content-security-policy': "default-src 'none'; sandbox",
			'cache-control': 'private, max-age=3600'
		}
	});
};
