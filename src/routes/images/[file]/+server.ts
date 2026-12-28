import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { IMAGE_DIR } from '$lib/server/db';
import { MIME } from '$lib/server/images';
import { sizedPhoto } from '$lib/server/photo-sizes';
import { PHOTO_WIDTHS } from '$lib/photo';

const FOREVER = 'public, max-age=31536000, immutable';
const respond = (bytes: Buffer, type: string, cache: string) => new Response(bytes as BodyInit, { headers: { 'content-type': type, 'cache-control': cache } });

/** A stored photo: the original, or with ?w= one of the smaller versions. */
export const GET = async ({ params, url }) => {
	const f = params.file;
	if (!/^[\w-]+\.(jpg|png|webp|gif|avif)$/.test(f)) throw error(404);
	const width = PHOTO_WIDTHS.find((w) => String(w) === url.searchParams.get('w'));
	const sized = width && (await sizedPhoto(f, width));
	if (sized) return respond(sized, MIME.webp, FOREVER);
	const original = await readFile(join(IMAGE_DIR, f)).catch(() => null);
	if (!original) throw error(404);
	// The original in place of a smaller version is asked for again after a day: by then it may resize.
	return respond(original, MIME[f.split('.').pop()!], width ? 'public, max-age=86400' : FOREVER);
};
