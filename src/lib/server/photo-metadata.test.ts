import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { IMAGE_DIR } = await import('./db');
const { storeImage } = await import('./images');
const { withoutMetadata } = await import('./photo-metadata');
const { GET } = await import('../../routes/images/[file]/+server');

/** A photo as a phone takes it: on its side, with the place, the device and a colour profile. */
const photo = async (format: 'jpeg' | 'png' | 'webp', options = {}) => {
	const noise = Buffer.from(Array.from({ length: 60 * 40 * 3 }, (_, i) => (i * 7919) % 251));
	const img = sharp(noise, { raw: { width: 60, height: 40, channels: 3 } })
		.withIccProfile('p3')
		.withExifMerge({ IFD0: { Make: 'SecretPhone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' } })
		.withMetadata({ orientation: 6 });
	return new Uint8Array(await img[format](options).toBuffer());
};
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(s);
const pixels = (b: Uint8Array) => sharp(b).rotate().raw().toBuffer();

describe('a stored photo', () => {
	it.each([['jpeg', {}], ['jpeg', { progressive: true }], ['webp', {}], ['webp', { lossless: true }]] as const)('%s %o loses what the camera wrote, and looks the same', async (format, options) => {
		const before = await photo(format, options);
		expect(has(before, 'SecretPhone')).toBe(true);
		const after = withoutMetadata(before);
		expect(has(after, 'SecretPhone')).toBe(false);
		const meta = await sharp(after).metadata();
		expect(meta.orientation).toBe(6);
		expect(meta.icc).toEqual((await sharp(before).metadata()).icc);
		expect(await pixels(after)).toEqual(await pixels(before));
		// Cleaned again it's the same file, so a copy brought back by an import is known for what it is.
		expect(withoutMetadata(after)).toEqual(after);
	});

	it('png loses its notes', async () => {
		const before = await photo('png');
		expect(has(before, 'SecretPhone')).toBe(true);
		const after = withoutMetadata(before);
		expect(has(after, 'SecretPhone')).toBe(false);
		expect((await sharp(after).raw().toBuffer()).equals(await sharp(before).raw().toBuffer())).toBe(true);
	});

	it('loses what a phone puts after the picture', async () => {
		const before = await photo('jpeg');
		const after = withoutMetadata(new Uint8Array([...before, ...before, 1, 2, 3]));
		expect(has(after, 'SecretPhone')).toBe(false);
		expect(after).toEqual(withoutMetadata(before));
	});

	it('is left as it was when it’s damaged or of another kind', async () => {
		const jpg = await photo('jpeg');
		for (const b of [jpg.slice(0, 40), jpg.slice(0, jpg.length - 200), new Uint8Array([0x47, 0x49, 0x46, 1, 2, 3]), new Uint8Array()]) expect(withoutMetadata(b)).toBe(b);
	});

	it('is cleaned when it’s stored, and an older one when it’s asked for', async () => {
		const before = await photo('jpeg');
		const name = storeImage('new', before)!;
		expect(has(readFileSync(join(IMAGE_DIR, name)), 'SecretPhone')).toBe(false);
		writeFileSync(join(IMAGE_DIR, 'old-1.jpg'), before);
		const res = await GET({ params: { file: 'old-1.jpg' }, url: new URL('http://x/images/old-1.jpg') } as never);
		expect(has(new Uint8Array(await res.arrayBuffer()), 'SecretPhone')).toBe(false);
	});
});
