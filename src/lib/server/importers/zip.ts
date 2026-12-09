import { unzipSync, gunzipSync, strFromU8 } from 'fflate';

export type Files = Record<string, Uint8Array>;

const MAX_TOTAL = 2 * 1024 * 1024 * 1024; // 2 GiB uncompressed, guards against zip bombs

export function unzip(bytes: Uint8Array): Files {
	let total = 0;
	return unzipSync(bytes, {
		filter: (f) => {
			if (f.name.endsWith('/') || f.name.includes('__MACOSX') || /(^|\/)\.[^/]/.test(f.name)) return false;
			total += f.originalSize;
			if (total > MAX_TOTAL) throw new Error('Archive is too large to import');
			return true;
		}
	});
}

export const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
export const isGzip = (b: Uint8Array) => b[0] === 0x1f && b[1] === 0x8b;
export const text = (b: Uint8Array) => strFromU8(b);
export const json = (b: Uint8Array) => JSON.parse(strFromU8(b).replace(/^﻿/, ''));
export const gunzip = (b: Uint8Array) => gunzipSync(b);

export const dirname = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
export const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);
