/**
 * Photos without what a camera or phone writes into them besides the picture: where and when it was taken, on which
 * device, by whom, and small copies of it. Anyone with a share link can fetch a photo. The picture itself isn't
 * touched, and which way up it goes and its colour profile stay.
 */

/** A photo's bytes without its metadata; a format this can't take apart (GIF, AVIF) or a damaged file comes back as it was. */
export function withoutMetadata(bytes: Uint8Array): Uint8Array {
	const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
	try {
		if (b[0] === 0xff && b[1] === 0xd8) return jpeg(b) ?? bytes;
		if (b.subarray(0, 8).equals(PNG)) return png(b) ?? bytes;
		if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return webp(b) ?? bytes;
	} catch {
		/* cut short: left as it is */
	}
	return bytes;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const joined = (parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

/** The orientation (1 to 8) in EXIF data, which starts with its byte order; 1, upright, when it doesn't say. */
function orientationIn(tiff: Buffer): number {
	const order = tiff.toString('latin1', 0, 2);
	if ((order !== 'II' && order !== 'MM') || tiff.length < 14) return 1;
	const u16 = (at: number) => (order === 'II' ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
	const start = order === 'II' ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
	if (start + 2 > tiff.length) return 1;
	const count = u16(start);
	for (let i = 0, at = start + 2; i < count && at + 12 <= tiff.length; i++, at += 12) {
		if (u16(at) !== 0x0112) continue;
		const o = u16(at + 8);
		return o >= 1 && o <= 8 ? o : 1;
	}
	return 1;
}

/** EXIF data that says only which way up the photo goes. */
function onlyOrientation(o: number): Buffer {
	const b = Buffer.alloc(26);
	b.write('MM\0*', 0, 'latin1');
	b.writeUInt32BE(8, 4); // where the one list of values starts
	b.writeUInt16BE(1, 8);
	b.writeUInt16BE(0x0112, 10);
	b.writeUInt16BE(3, 12);
	b.writeUInt32BE(1, 14);
	b.writeUInt16BE(o, 18);
	return b;
}

function jpeg(b: Buffer): Uint8Array | null {
	const kept: Buffer[] = [];
	let orientation = 1;
	let at = 2;
	for (;;) {
		if (b[at] !== 0xff) return null;
		while (b[at + 1] === 0xff) at++; // padding
		const marker = b[at + 1];
		if (marker === undefined) return null;
		if (marker === 0xd9) {
			// The end. Phones put more after it: a clip, or the photo again at another size with its own metadata.
			kept.push(b.subarray(at, at + 2));
			break;
		}
		const end = at + 2 + b.readUInt16BE(at + 2);
		if (end > b.length) return null;
		const segment = b.subarray(at, end);
		const says = (name: string) => segment.toString('latin1', 4, 4 + name.length) === name;
		if (marker === 0xe1 && says('Exif\0\0') && orientation === 1) orientation = orientationIn(segment.subarray(10));
		const isAppData = marker >= 0xe0 && marker <= 0xef;
		// Kept: JFIF, the colour profile, and Adobe's note on how the colours are stored.
		const needed = (marker === 0xe0 && says('JFIF\0')) || (marker === 0xe2 && says('ICC_PROFILE\0')) || (marker === 0xee && says('Adobe'));
		if ((!isAppData && marker !== 0xfe) || needed) kept.push(segment);
		at = end;
		if (marker !== 0xda) continue;
		// The picture's data runs until a marker that isn't part of it.
		const from = at;
		for (at = b.indexOf(0xff, at); at >= 0; at = b.indexOf(0xff, at + 1)) {
			const next = b[at + 1];
			if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
		}
		if (at < 0 || at + 1 >= b.length) return null;
		kept.push(b.subarray(from, at));
	}
	const head: Buffer[] = [b.subarray(0, 2)];
	if (orientation !== 1) {
		const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), Buffer.from('Exif\0\0', 'latin1'), onlyOrientation(orientation)]);
		exif.writeUInt16BE(exif.length - 2, 2);
		// JFIF, where there is one, comes first.
		if (kept[0]?.[1] === 0xe0) head.push(kept.shift()!);
		head.push(exif);
	}
	return joined([...head, ...kept]);
}

/** Pieces of a PNG that say something about it rather than being the picture. */
const PNG_NOTES = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

function png(b: Buffer): Uint8Array | null {
	const kept: Buffer[] = [b.subarray(0, 8)];
	for (let at = 8; ; ) {
		const end = at + 12 + b.readUInt32BE(at);
		if (end > b.length) return null;
		const type = b.toString('latin1', at + 4, at + 8);
		if (!PNG_NOTES.has(type)) kept.push(b.subarray(at, end));
		if (type === 'IEND') return joined(kept);
		at = end;
	}
}

const WEBP_XMP = 0x04;
const WEBP_EXIF = 0x08;

function webp(b: Buffer): Uint8Array | null {
	const end = Math.min(b.length, 8 + b.readUInt32LE(4));
	const kept: Buffer[] = [];
	let header: Buffer | null = null;
	let orientation = 1;
	for (let at = 12; at + 8 <= end; ) {
		const size = b.readUInt32LE(at + 4);
		const next = at + 8 + size + (size % 2);
		if (at + 8 + size > b.length) return null;
		const type = b.toString('latin1', at, at + 4);
		const chunk = b.subarray(at, Math.min(next, b.length));
		if (type === 'EXIF') {
			const data = b.subarray(at + 8, at + 8 + size);
			orientation = orientationIn(data.toString('latin1', 0, 6) === 'Exif\0\0' ? data.subarray(6) : data);
		} else if (type === 'VP8X') kept.push((header = Buffer.from(chunk)));
		else if (type !== 'XMP ') kept.push(chunk);
		at = next;
	}
	if (!header) return null; // the plain form has no room for metadata
	header[8] &= ~(WEBP_XMP | WEBP_EXIF);
	if (orientation !== 1) {
		header[8] |= WEBP_EXIF;
		const exif = Buffer.alloc(8 + 26);
		exif.write('EXIF', 0, 'latin1');
		exif.writeUInt32LE(26, 4);
		onlyOrientation(orientation).copy(exif, 8);
		kept.push(exif);
	}
	const body = Buffer.concat(kept);
	const start = Buffer.alloc(12);
	start.write('RIFF', 0, 'latin1');
	start.writeUInt32LE(4 + body.length, 4);
	start.write('WEBP', 8, 'latin1');
	return joined([start, body]);
}
