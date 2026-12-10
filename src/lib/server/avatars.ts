import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { IMAGE_DIR, get, run } from './db';
import { sniffImage } from './images';

/* Profile pictures. The browser crops and shrinks them to a square before upload; the server
   only checks that what arrives is a small image. They live with the recipe photos, so backups
   carry them and /images/ serves them. */

export const MAX_AVATAR = 2 * 1024 * 1024;

const fileOf = (userId: string) => get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id = ?', userId)?.avatar ?? null;

function unlinkAvatar(name: string | null) {
	if (!name || !/^avatar-[\w-]+\.\w+$/.test(name)) return;
	const p = join(IMAGE_DIR, name);
	if (existsSync(p)) unlinkSync(p);
}

/** Store a new picture for someone, replacing the old one. Null when it isn't a (small enough) image. */
export function setAvatar(userId: string, bytes: Uint8Array): string | null {
	if (!bytes.length || bytes.length > MAX_AVATAR) return null;
	const ext = sniffImage(bytes);
	if (!ext) return null;
	const old = fileOf(userId);
	const name = `avatar-${userId}-${createHash('sha1').update(bytes).digest('hex').slice(0, 10)}.${ext}`;
	writeFileSync(join(IMAGE_DIR, name), bytes);
	run('UPDATE users SET avatar = ? WHERE id = ?', name, userId);
	if (old !== name) unlinkAvatar(old);
	return name;
}

export function removeAvatar(userId: string) {
	const old = fileOf(userId);
	run('UPDATE users SET avatar = NULL WHERE id = ?', userId);
	unlinkAvatar(old);
}

/** Read an uploaded picture from a form field or a raw request body. */
export async function avatarBytes(request: Request): Promise<Uint8Array | null> {
	const type = request.headers.get('content-type') ?? '';
	if (type.startsWith('multipart/form-data')) {
		const f = (await request.formData()).get('image') ?? null;
		return f instanceof File && f.size ? new Uint8Array(await f.arrayBuffer()) : null;
	}
	const b = new Uint8Array(await request.arrayBuffer());
	return b.length ? b : null;
}
