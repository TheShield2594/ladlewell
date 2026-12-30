import { describe, expect, it } from 'vitest';
import { gzipSync, strToU8, zipSync } from 'fflate';
import { allowance, gunzip, unzip, zipNames } from '../zip';

const MB = 1024 * 1024;

describe('compressed uploads', () => {
	it('open when they unpack to a believable size', () => {
		const text = strToU8(JSON.stringify(Array.from({ length: 20000 }, (_, i) => ({ name: `Recipe ${i}`, steps: ['Mix', 'Bake'] }))));
		const photo = crypto.getRandomValues(new Uint8Array(65536));
		const files = unzip(zipSync({ 'recipes.json': text, 'photo.jpg': [photo, { level: 0 }] }));
		expect(files['recipes.json'].length).toBe(text.length);
		expect(files['photo.jpg']).toEqual(photo);
		expect(gunzip(gzipSync(text)).length).toBe(text.length);
	});

	it('are refused when a small file would unpack to a huge one', () => {
		const zeros = new Uint8Array(60 * MB);
		const bomb = zipSync({ a: zeros, b: zeros }, { level: 9 });
		expect(bomb.length).toBeLessThan(MB);
		expect(() => unzip(bomb)).toThrow('too large');
		expect(() => gunzip(gzipSync(new Uint8Array(120 * MB)))).toThrow('too large');
	});

	it('are refused when many entries share one stored block and lie about its size', () => {
		const zip = zipSync({ a: [new Uint8Array(4 * MB), { level: 0 }] });
		const view = new DataView(zip.buffer, zip.byteOffset, zip.length);
		const end = zip.length - 22, start = view.getUint32(end + 16, true);
		const entry = zip.slice(start, end), n = 100;
		new DataView(entry.buffer).setUint32(24, 0, true); // "original size: 0"
		const out = new Uint8Array(start + entry.length * n + 22);
		out.set(zip.subarray(0, start));
		for (let i = 0; i < n; i++) out.set(entry, start + i * entry.length);
		out.set(zip.subarray(end), start + n * entry.length);
		const tail = new DataView(out.buffer, out.length - 22);
		tail.setUint16(8, n, true);
		tail.setUint16(10, n, true);
		expect(() => unzip(out)).toThrow('too large');
	});

	it('are stopped at what they really unpack to, whatever they say', () => {
		const zip = zipSync({ a: new Uint8Array(120 * MB) }, { level: 9 });
		const view = new DataView(zip.buffer, zip.byteOffset, zip.length);
		view.setUint32(view.getUint32(zip.length - 6, true) + 24, 10, true); // "original size: 10 bytes"
		expect(() => unzip(zip)).toThrow('too large');
		const gz = gzipSync(new Uint8Array(120 * MB));
		new DataView(gz.buffer, gz.byteOffset).setUint32(gz.length - 4, 10, true);
		expect(() => gunzip(gz)).toThrow();
	});

	it('share one allowance inside another archive', () => {
		const inner = zipSync({ a: new Uint8Array(60 * MB) }, { level: 9 });
		const left = allowance({ one: inner, two: inner });
		expect(unzip(inner, left).a.length).toBe(60 * MB);
		expect(() => unzip(inner, left)).toThrow('too large');
	});

	it('list their names, and nothing when they aren’t a zip', () => {
		expect(zipNames(zipSync({ 'crème.txt': strToU8('x'), 'b/c': strToU8('y') }))).toEqual(['crème.txt', 'b/c']);
		expect(zipNames(strToU8('no zip'))).toEqual([]);
		expect(() => unzip(strToU8('PK no zip'))).toThrow('Not a zip');
	});
});
