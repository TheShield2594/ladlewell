import { error } from '@sveltejs/kit';
import { readFileSync } from 'node:fs';
import { recipeAssetFile } from '$lib/server/assets';
import { recipeFor } from '$lib/server/recipe-access';

export const GET = ({ params, url, locals }) => {
	recipeFor(locals, params.slug);
	const a = recipeAssetFile(params.slug, params.id);
	if (!a) throw error(404);
	// Only images, PDFs, audio and video open inline; everything else downloads, so an uploaded page can't run in our origin.
	const inline = url.searchParams.has('view') && /^(image\/(png|jpeg|webp|gif)|application\/pdf|video\/|audio\/)/.test(a.mime);
	return new Response(readFileSync(a.path), {
		headers: {
			'content-type': inline ? a.mime : 'application/octet-stream',
			'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
			'content-security-policy': "default-src 'none'; sandbox",
			'cache-control': 'private, max-age=3600'
		}
	});
};
