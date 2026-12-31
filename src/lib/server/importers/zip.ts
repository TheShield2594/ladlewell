import { gunzipSync, inflateRawSync } from 'node:zlib';
import { strFromU8 } from 'fflate';

export type Files = Record<string, Uint8Array>;

const MB = 1024 * 1024;
/**
 * How much a compressed file may unpack to, so a small one can't fill the memory: photos hardly shrink and
 * recipe text shrinks to about a tenth, so real exports stay well inside this. Never over 2 GiB.
 */
const limit = (compressed: number) => Math.min(2048 * MB, 100 * MB + 10 * compressed);
const TOO_LARGE = 'Archive is too large to import';

/** What unpacking may still make. Archives inside an archive share one, so that many small ones can't add up. */
export interface Allowance { left: number }
/** For the archives among these files. */
export const allowance = (files: Files): Allowance => ({ left: 100 * MB + 10 * Object.values(files).reduce((n, f) => n + f.length, 0) });

/** Run an unpacker of Node's, which stops as soon as it has made more than is left. */
function unpack(left: Allowance, run: (most: number) => Buffer): Uint8Array {
	let out: Buffer;
	try {
		out = run(Math.max(1, left.left));
	} catch (e) {
		throw (e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE' ? new Error(TOO_LARGE) : e;
	}
	take(left, out.length);
	return new Uint8Array(out.buffer, out.byteOffset, out.length);
}
function take(left: Allowance, bytes: number) {
	if ((left.left -= bytes) < 0) throw new Error(TOO_LARGE);
}

interface Entry { name: string; method: number; compressed: number; offset: number }

const NOT_A_ZIP = 'Not a zip file, or an incomplete one';
const MAX_ENTRIES = 200_000;

/** What a zip file lists, from the directory at its end. */
function entriesOf(b: Buffer): Entry[] {
	let end = b.length - 22;
	while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) if (--end < b.length - 22 - 0xffff) end = -1;
	if (end < 0) throw new Error(NOT_A_ZIP);
	let count = b.readUInt16LE(end + 10);
	let at = b.readUInt32LE(end + 16);
	// Past what those fields hold, the numbers are in a larger record, found through the one before this.
	if ((count === 0xffff || at === 0xffffffff) && end >= 20 && b.readUInt32LE(end - 20) === 0x07064b50) {
		const big = Number(b.readBigUInt64LE(end - 12));
		if (big + 56 > end || b.readUInt32LE(big) !== 0x06064b50) throw new Error(NOT_A_ZIP);
		count = Number(b.readBigUInt64LE(big + 32));
		at = Number(b.readBigUInt64LE(big + 48));
	}
	if (count > MAX_ENTRIES) throw new Error(TOO_LARGE);
	const out: Entry[] = [];
	for (let n = 0; n < count; n++) {
		if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) throw new Error(NOT_A_ZIP);
		const nameEnd = at + 46 + b.readUInt16LE(at + 28);
		const extraEnd = Math.min(b.length, nameEnd + b.readUInt16LE(at + 30));
		// Without the flag for UTF-8 a name is in some older code page.
		const e: Entry = {
			name: b.toString(b.readUInt16LE(at + 8) & 0x0800 ? 'utf8' : 'latin1', at + 46, nameEnd),
			method: b.readUInt16LE(at + 10), compressed: b.readUInt32LE(at + 20), offset: b.readUInt32LE(at + 42)
		};
		const size = b.readUInt32LE(at + 24);
		for (let x = nameEnd; x + 4 <= extraEnd; x += 4 + b.readUInt16LE(x + 2)) {
			if (b.readUInt16LE(x) !== 1) continue;
			let v = x + 4;
			const next = () => {
				if (v + 8 > extraEnd) throw new Error(NOT_A_ZIP);
				return Number(b.readBigUInt64LE((v += 8) - 8));
			};
			if (size === 0xffffffff) next();
			if (e.compressed === 0xffffffff) e.compressed = next();
			if (e.offset === 0xffffffff) e.offset = next();
			break;
		}
		out.push(e);
		at = extraEnd + b.readUInt16LE(at + 32);
	}
	return out;
}

const asBuffer = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length);

/** The names in a zip file; none when it isn't one. */
export function zipNames(bytes: Uint8Array): string[] {
	try {
		return entriesOf(asBuffer(bytes)).map((e) => e.name);
	} catch {
		return [];
	}
}

/** The files of a zip. Sizes are counted as they're unpacked: what the zip says of them can be anything. */
export function unzip(bytes: Uint8Array, left: Allowance = { left: limit(bytes.length) }): Files {
	const b = asBuffer(bytes);
	const own = { left: Math.min(left.left, limit(bytes.length)) };
	const before = own.left;
	const out: Files = {};
	for (const e of entriesOf(b)) {
		if (e.name.endsWith('/') || e.name.includes('__MACOSX') || /(^|\/)\.[^/]/.test(e.name)) continue;
		if (e.offset + 30 > b.length || b.readUInt32LE(e.offset) !== 0x04034b50) throw new Error(NOT_A_ZIP);
		const start = e.offset + 30 + b.readUInt16LE(e.offset + 26) + b.readUInt16LE(e.offset + 28);
		if (start + e.compressed > b.length) throw new Error(NOT_A_ZIP);
		const data = b.subarray(start, start + e.compressed);
		if (e.method === 0) {
			take(own, data.length);
			out[e.name] = new Uint8Array(data);
		} else if (e.method === 8) out[e.name] = unpack(own, (most) => inflateRawSync(data, { maxOutputLength: most }));
		else throw new Error(`${e.name} is compressed in a way Ladlewell can’t read`);
	}
	left.left -= before - own.left;
	return out;
}

export const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
export const isGzip = (b: Uint8Array) => b[0] === 0x1f && b[1] === 0x8b;
export const text = (b: Uint8Array) => strFromU8(b);
export const json = (b: Uint8Array) => JSON.parse(strFromU8(b).replace(/^﻿/, ''));
export const gunzip = (b: Uint8Array, left: Allowance = { left: limit(b.length) }) =>
	unpack(left, (most) => gunzipSync(b, { maxOutputLength: Math.min(most, limit(b.length)) }));

export const dirname = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
export const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);
