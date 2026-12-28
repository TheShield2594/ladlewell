import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Recipe } from '$lib/types';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { removeImage, storeImage } = await import('./images');
const { sizedPhoto, SIZES_DIR } = await import('./photo-sizes');
const { cookbookPdf } = await import('./pdf');
const { cleanOrphans } = await import('./maintenance');
const { IMAGE_DIR } = await import('./db');
const { GET } = await import('../../routes/images/[file]/+server');

/** A noisy photo, which compresses about as badly as a real one. */
const photo = async (width: number, height: number, orientation?: number) => {
	const img = sharp({ create: { width, height, channels: 3, background: '#a52', noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).jpeg({ quality: 92 });
	return new Uint8Array(await (orientation ? img.withMetadata({ orientation }) : img).toBuffer());
};
const kept = () => (existsSync(SIZES_DIR) ? readdirSync(SIZES_DIR) : []);
const ask = (file: string, w?: string) => (GET as any)({ params: { file }, url: new URL(`http://x.test/images/${file}${w ? `?w=${w}` : ''}`) }) as Promise<Response>;

describe('smaller versions of photos', () => {
	it('fit the width asked for, upright, and are made once', async () => {
		const name = storeImage('big', await photo(1600, 1200, 6))!;
		const [a, b] = await Promise.all([sizedPhoto(name, 480), sizedPhoto(name, 480)]);
		expect(a).toBe(b);
		expect(await sharp(a!).metadata()).toMatchObject({ format: 'webp', width: 480, height: 640 });
		expect(kept()).toEqual([`${name}.480.webp`]);
		expect(await sizedPhoto(name, 480)).toEqual(a);
	});

	it('are never larger than the photo', async () => {
		const name = storeImage('little', await photo(300, 200))!;
		expect(await sharp((await sizedPhoto(name, 1280))!).metadata()).toMatchObject({ width: 300, height: 200 });
	});

	it('go with their photo, or in the cleanup when it went some other way', async () => {
		const name = storeImage('gone', await photo(600, 400))!;
		await sizedPhoto(name, 480);
		removeImage(name);
		expect(kept().filter((f) => f.startsWith(name))).toEqual([]);
		// Removed while a smaller version was being made, or by a restore that knows nothing of them
		const quick = storeImage('quick', await photo(601, 400))!;
		const making = sizedPhoto(quick, 480);
		removeImage(quick);
		await making;
		expect(kept().filter((f) => f.startsWith(quick))).toEqual([]);
		const restored = storeImage('restored', await photo(602, 400))!;
		await sizedPhoto(restored, 480);
		rmSync(join(IMAGE_DIR, restored));
		await expect(ask(restored, '480')).rejects.toMatchObject({ status: 404 });
		writeFileSync(join(SIZES_DIR, 'lost-1.jpg.480.webp'), 'x');
		cleanOrphans();
		expect(kept()).not.toContain('lost-1.jpg.480.webp');
	});

	it('are served by width, and the original for anything else', async () => {
		const bytes = await photo(900, 600);
		const name = storeImage('served', bytes)!;
		const small = await ask(name, '480');
		expect(small.headers.get('content-type')).toBe('image/webp');
		expect(await sharp(await small.arrayBuffer()).metadata()).toMatchObject({ width: 480 });
		for (const w of [undefined, '481', 'x']) {
			const res = await ask(name, w);
			expect(res.headers.get('content-type')).toBe('image/jpeg');
			expect((await res.arrayBuffer()).byteLength).toBe(bytes.length);
		}
		await expect(ask('none.jpg', '480')).rejects.toMatchObject({ status: 404 });
	});

	it('leave a photo that can’t be read, or that moves, as it is', async () => {
		const broken = storeImage('broken', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3]))!;
		const res = await ask(broken, '480');
		expect([res.status, res.headers.get('content-type'), res.headers.get('cache-control')]).toEqual([200, 'image/jpeg', 'public, max-age=86400']);
		const frames = await sharp(Buffer.concat([Buffer.alloc(20 * 20 * 3, 0), Buffer.alloc(20 * 20 * 3, 255)]), { raw: { width: 20, height: 40, channels: 3, pageHeight: 20 } }).gif().toBuffer();
		const moving = storeImage('moving', new Uint8Array(frames))!;
		expect((await sharp(frames).metadata()).pages).toBe(2);
		expect(await sizedPhoto(moving, 480)).toBeNull();
	});

	it('keep a cookbook PDF small', async () => {
		const bytes = await photo(3000, 2000);
		const image = storeImage('book', bytes)!;
		expect(existsSync(join(IMAGE_DIR, image))).toBe(true);
		const r = { name: 'Dal', image, description: '', servings: 4, ingredients: [], steps: [], notes: [], tags: [], categories: [], tools: [], settings: {}, extras: {}, allergens: [], diet: 'vegan' } as unknown as Recipe;
		const pdf = await cookbookPdf({ name: 'Book', description: '' }, [r, r], { site: 'Test' });
		const sized = (await sizedPhoto(image, 1280, 'jpg'))!.length;
		expect(pdf.length).toBeGreaterThan(sized);
		expect(pdf.length).toBeLessThan(bytes.length);
	});
});
