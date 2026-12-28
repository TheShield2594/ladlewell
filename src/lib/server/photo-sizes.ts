/**
 * Smaller versions of stored photos, made the first time one is asked for and kept next to the images folder
 * (so backups leave them out: they can always be made again). Phone cameras make 3 MB photos; a card needs 30 KB.
 *
 * The resizer (sharp) is native code. Where it can't run, such as on a processor its builds don't support, photos
 * are served as they are.
 */
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DATA_DIR, IMAGE_DIR } from './db';
import { PHOTO_WIDTHS, type PhotoWidth } from '$lib/photo';

export const SIZES_DIR = join(DATA_DIR, 'image-sizes');

const FORMATS = ['webp', 'jpg'] as const;
type Format = (typeof FORMATS)[number];

let sharp: Promise<typeof import('sharp').default | null> | undefined;
const loadSharp = () =>
	(sharp ??= import('sharp').then(
		({ default: s }) => {
			// Photos are resized two at a time (below), each on one thread, with nothing kept in memory in between.
			s.concurrency(1);
			s.cache(false);
			return s;
		},
		(e) => {
			console.warn(`Photos can't be resized here, so they are served full size: ${(e as Error).message.split('\n')[0]}`);
			return null;
		}
	));

/* A page of recipes asks for many photos at once: a few are resized at a time, so memory stays low. */
const AT_ONCE = 2;
let busy = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
	if (busy >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
	else busy++;
	try {
		return await work();
	} finally {
		// The place goes straight to the next in line, or is given up.
		const next = waiting.shift();
		if (next) next();
		else busy--;
	}
}

const sizedName = (name: string, width: PhotoWidth, format: Format) => `${name}.${width}.${format}`;
const making = new Map<string, Promise<Buffer | null>>();

async function make(name: string, width: PhotoWidth, format: Format): Promise<Buffer | null> {
	const s = await loadSharp();
	if (!s) return null;
	const original = join(IMAGE_DIR, name);
	return inTurn(async () => {
		try {
			// Upright as its camera held it; never enlarged. An animation would lose all but its
			// first frame, so on screen it stays as it is.
			const img = s(original).rotate();
			if (format === 'webp' && ((await img.metadata()).pages ?? 1) > 1) return null;
			img.resize({ width, withoutEnlargement: true });
			const bytes = await (format === 'jpg' ? img.flatten({ background: '#fff' }).jpeg({ quality: 82 }) : img.webp({ quality: 78 })).toBuffer();
			// Kept only while the photo is still there: it may have been removed meanwhile. A full disk only means making it again.
			if (existsSync(original)) await keep(original, sizedName(name, width, format), bytes).catch(() => {});
			return bytes;
		} catch {
			return null; // not a photo sharp can read
		}
	});
}

/** Written under another name first, so nobody reads half a file. */
async function keep(original: string, file: string, bytes: Buffer) {
	mkdirSync(SIZES_DIR, { recursive: true });
	const tmp = join(SIZES_DIR, `${crypto.randomUUID()}.tmp`);
	try {
		await writeFile(tmp, bytes);
		await rename(tmp, join(SIZES_DIR, file));
		// Removed while this was being written: its smaller versions were cleared before this one arrived.
		if (!existsSync(original)) rmSync(join(SIZES_DIR, file), { force: true });
	} finally {
		rmSync(tmp, { force: true });
	}
}

/** A stored photo at most `width` pixels wide, or null when it can't be resized (the original is what there is). */
export async function sizedPhoto(name: string, width: PhotoWidth, format: Format = 'webp'): Promise<Buffer | null> {
	// A smaller version never outlives its photo, however that went (a restored backup may not have it).
	if (!existsSync(join(IMAGE_DIR, name))) return null;
	const file = sizedName(name, width, format);
	const kept = await readFile(join(SIZES_DIR, file)).catch(() => null);
	if (kept) return kept;
	let job = making.get(file);
	if (!job) {
		job = make(name, width, format).finally(() => making.delete(file));
		making.set(file, job);
	}
	return job;
}

/** Remove a photo's smaller versions, along with the photo. */
export function removeSizes(name: string) {
	for (const w of PHOTO_WIDTHS) for (const f of FORMATS) rmSync(join(SIZES_DIR, sizedName(name, w, f)), { force: true });
}

/** Remove the smaller versions of photos that aren't there any more, as after restoring a backup. */
export function cleanSizes() {
	if (!existsSync(SIZES_DIR)) return;
	const photos = new Set(readdirSync(IMAGE_DIR));
	for (const f of readdirSync(SIZES_DIR)) if (!photos.has(f.replace(/\.\d+\.\w+$/, ''))) rmSync(join(SIZES_DIR, f), { force: true });
}
