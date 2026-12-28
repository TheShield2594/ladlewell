import { unzipSync, gunzipSync, strFromU8 } from 'fflate';

export type Files = Record<string, Uint8Array>;

const MB = 1024 * 1024;
/**
 * How much a compressed file may unpack to, so a small one can't fill the memory: photos hardly shrink and
 * recipe text shrinks to about a tenth, so real exports stay well inside this. Never over 2 GiB.
 */
const limit = (compressed: number) => Math.min(2048 * MB, 100 * MB + 10 * compressed);
const TOO_LARGE = 'Archive is too large to import';

export function unzip(bytes: Uint8Array): Files {
	const most = limit(bytes.length);
	let total = 0;
	return unzipSync(bytes, {
		filter: (f) => {
			if (f.name.endsWith('/') || f.name.includes('__MACOSX') || /(^|\/)\.[^/]/.test(f.name)) return false;
			// Stored entries are copied at their stored size, whatever they say their original size is.
			total += Math.max(f.size, f.originalSize);
			if (total > most) throw new Error(TOO_LARGE);
			return true;
		}
	});
}

export const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
export const isGzip = (b: Uint8Array) => b[0] === 0x1f && b[1] === 0x8b;
export const text = (b: Uint8Array) => strFromU8(b);
export const json = (b: Uint8Array) => JSON.parse(strFromU8(b).replace(/^﻿/, ''));
/** Unpacks to exactly the size a gzip file ends with, so that size is what's checked. */
export function gunzip(b: Uint8Array): Uint8Array {
	const size = b.length < 4 ? 0 : new DataView(b.buffer, b.byteOffset + b.length - 4, 4).getUint32(0, true);
	if (size > limit(b.length)) throw new Error(TOO_LARGE);
	return gunzipSync(b);
}

export const dirname = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
export const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);
