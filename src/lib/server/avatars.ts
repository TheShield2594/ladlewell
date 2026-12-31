import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { IMAGE_DIR, get, run } from './db';
import { withoutMetadata } from './photo-metadata';
import { sniffImage } from './images';
import { removeSizes } from './photo-sizes';

/* Profile pictures. The browser crops and shrinks them to a square before upload; the server
   only checks that what arrives is a small image. They live with the recipe photos, so backups
   carry them and /images/ serves them. */

export const MAX_AVATAR = 2 * 1024 * 1024;

const fileOf = (userId: string) => get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id = ?', userId)?.avatar ?? null;

function unlinkAvatar(name: string | null) {
	if (!name || !/^avatar-[\w-]+\.\w+$/.test(name)) return;
	const p = join(IMAGE_DIR, name);
	if (existsSync(p)) unlinkSync(p);
	removeSizes(name);
}

/** Store a new picture for someone, replacing the old one. Null when it isn't a (small enough) image. */
export function setAvatar(userId: string, original: Uint8Array): string | null {
	if (!original.length || original.length > MAX_AVATAR) return null;
	const ext = sniffImage(original);
	if (!ext) return null;
	const bytes = withoutMetadata(original);
	const old = fileOf(userId);
	const name = `avatar-${userId}-${createHash('sha1').update(bytes).digest('hex').slice(0, 10)}.${ext}`;
	writeFileSync(join(IMAGE_DIR, name), bytes);
	// The account may have been removed while the upload arrived.
	if (!run('UPDATE users SET avatar = ? WHERE id = ?', name, userId).changes) {
		unlinkAvatar(name);
		return null;
	}
	if (old !== name) unlinkAvatar(old);
	return name;
}

export function removeAvatar(userId: string) {
	const old = fileOf(userId);
	run('UPDATE users SET avatar = NULL WHERE id = ?', userId);
	unlinkAvatar(old);
}

export class TooLarge extends Error {}

/** A request body, but never more than `max` bytes of it: larger bodies stop with TooLarge as soon as they pass it. */
export async function readCapped(request: Request, max: number): Promise<Uint8Array> {
	const declared = Number(request.headers.get('content-length'));
	if (declared > max) throw new TooLarge();
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > max) {
			await reader.cancel();
			throw new TooLarge();
		}
		chunks.push(value);
	}
	const out = new Uint8Array(size);
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.length;
	}
	return out;
}

/** Read an uploaded picture from a form field or a raw request body, refusing anything much over MAX_AVATAR. */
export async function avatarBytes(request: Request): Promise<Uint8Array | null> {
	const type = request.headers.get('content-type') ?? '';
	// Room for the multipart wrapping around the picture.
	const raw = await readCapped(request, MAX_AVATAR + 64 * 1024);
	if (type.startsWith('multipart/form-data')) {
		const f = (await new Response(new Blob([raw as Uint8Array<ArrayBuffer>]), { headers: { 'content-type': type } }).formData()).get('image') ?? null;
		return f instanceof File && f.size ? new Uint8Array(await f.arrayBuffer()) : null;
	}
	return raw.length ? raw : null;
}
