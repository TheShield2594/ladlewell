/**
 * The server accepts any body size (BODY_SIZE_LIMIT=Infinity) because signed-in people upload Mealie backups
 * and whole libraries. Someone who isn't signed in only ever sends small forms (sign-in, setup, sign-up,
 * password reset), so their requests are capped here: no one can tie up the server with a huge upload
 * without an account.
 */
export const ANONYMOUS_BODY_LIMIT = 1024 * 1024;

/** For signed-in people: room for a recipe with many photos, or several attachments. */
export const MEMBER_BODY_LIMIT = 250 * 1024 * 1024;
/** For Import, which reads a library into memory. */
export const IMPORT_LIMIT = 4 * 1024 ** 3;
/** For backups, which go to disk as they arrive. Admins only. */
export const UPLOAD_LIMIT = 20 * 1024 ** 3;

import { error } from '@sveltejs/kit';

/** SvelteKit's 413, so an action that reads too much answers "too large" rather than a server error. */
function tooLarge(max: number): unknown {
	try {
		error(413, `Request body is over ${max} bytes`);
	} catch (e) {
		return e;
	}
}

/**
 * The request as it is when its body fits in `max` bytes; null when its Content-Length already says it doesn't.
 * A body without a length (chunked) is counted as it is read and fails with a 413 past the limit.
 */
export function limitBody(request: Request, max: number): Request | null {
	if (!request.body) return request;
	const declared = Number(request.headers.get('content-length'));
	if (declared > max) return null;
	let seen = 0;
	const counted = request.body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, out) {
				seen += chunk.byteLength;
				if (seen > max) out.error(tooLarge(max));
				else out.enqueue(chunk);
			}
		})
	);
	return new Request(request, { body: counted, duplex: 'half' } as RequestInit);
}
