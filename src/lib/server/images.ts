import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { IMAGE_DIR, get } from './db';
import { download } from './outbound';
import { removeSizes } from './photo-sizes';
import { withoutMetadata } from './photo-metadata';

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

/** Store image bytes, without the place and time a camera adds, and return the file name to keep on the recipe. Returns null if it isn't an image. */
export function storeImage(recipeId: string, original: Uint8Array): string | null {
	if (original.length > MAX_IMAGE) return null;
	const ext = sniffImage(original);
	if (!ext) return null;
	const bytes = withoutMetadata(original);
	const hash = createHash('sha1').update(bytes).digest('hex').slice(0, 10);
	const name = `${recipeId}-${hash}.${ext}`;
	writeFileSync(join(IMAGE_DIR, name), bytes);
	return name;
}

export function removeImage(name: string | null | undefined) {
	if (!name || name.includes('/') || name.includes('..')) return;
	// A duplicated recipe, a journal entry or an earlier version of the recipe may still point at the same file
	if (get('SELECT 1 FROM recipes WHERE image = ? UNION ALL SELECT 1 FROM journal WHERE image = ? UNION ALL SELECT 1 FROM recipe_versions WHERE image = ? LIMIT 1', name, name, name)) return;
	const p = join(IMAGE_DIR, name);
	if (existsSync(p)) unlinkSync(p);
	removeSizes(name);
}

/** Download a photo from an address someone gave, through the outbound guard. Null unless it is an image. */
export async function fetchImage(url: string, headers: Record<string, string> = {}): Promise<Uint8Array | null> {
	try {
		const res = await download(url, { headers: { 'user-agent': 'Mozilla/5.0 (Ladlewell recipe importer)', ...headers }, maxBytes: MAX_IMAGE });
		if (!res.ok) return null;
		const buf = new Uint8Array(res.body);
		return sniffImage(buf) ? buf : null;
	} catch {
		return null;
	}
}
