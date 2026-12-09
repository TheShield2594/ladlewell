import { writeFileSync, unlinkSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { IMAGE_DIR, get } from './db';

const TYPES: [string, (b: Uint8Array) => boolean][] = [
	['jpg', (b) => b[0] === 0xff && b[1] === 0xd8],
	['png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
	['webp', (b) => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45],
	['gif', (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
	['avif', (b) => String.fromCharCode(...b.slice(4, 12)) === 'ftypavif']
];

export const MIME: Record<string, string> = {
	jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif'
};

export function sniffImage(bytes: Uint8Array): string | null {
	if (bytes.length < 12) return null;
	return TYPES.find(([, test]) => test(bytes))?.[0] ?? null;
}

const MAX_IMAGE = 15 * 1024 * 1024;

/** Store image bytes, return the file name to keep on the recipe. Returns null if it isn't an image. */
export function storeImage(recipeId: string, bytes: Uint8Array): string | null {
	if (bytes.length > MAX_IMAGE) return null;
	const ext = sniffImage(bytes);
	if (!ext) return null;
	const hash = createHash('sha1').update(bytes).digest('hex').slice(0, 10);
	const name = `${recipeId}-${hash}.${ext}`;
	writeFileSync(join(IMAGE_DIR, name), bytes);
	return name;
}

export function removeImage(name: string | null | undefined) {
	if (!name || name.includes('/') || name.includes('..')) return;
	// A duplicated recipe or a journal entry may still point at the same file
	if (get('SELECT 1 FROM recipes WHERE image = ? UNION ALL SELECT 1 FROM journal WHERE image = ? LIMIT 1', name, name)) return;
	const p = join(IMAGE_DIR, name);
	if (existsSync(p)) unlinkSync(p);
}

export async function fetchImage(url: string, headers: Record<string, string> = {}): Promise<Uint8Array | null> {
	try {
		const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Ladlewell recipe importer)', ...headers }, signal: AbortSignal.timeout(20000) });
		if (!res.ok) return null;
		const buf = new Uint8Array(await res.arrayBuffer());
		return sniffImage(buf) ? buf : null;
	} catch {
		return null;
	}
}

export const ASSET_DIR = join(IMAGE_DIR, '..', 'assets');
const MAX_ASSET = 50 * 1024 * 1024;

/** Recipe attachments (PDFs, scans, videos…) are stored under an opaque id, never the user's file name. */
export function storeAsset(bytes: Uint8Array): string | null {
	if (bytes.length > MAX_ASSET) return null;
	mkdirSync(ASSET_DIR, { recursive: true });
	const file = crypto.randomUUID();
	writeFileSync(join(ASSET_DIR, file), bytes);
	return file;
}

export function removeAsset(file: string) {
	if (!/^[0-9a-f-]{36}$/.test(file)) return;
	const p = join(ASSET_DIR, file);
	if (existsSync(p)) unlinkSync(p);
}
