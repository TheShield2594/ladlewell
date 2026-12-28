/**
 * Zip files of any size, read and written a piece at a time: a library with thousands of photos never has to
 * fit in memory (Node can't hold more than 2 GB in one go), and other requests are answered in between.
 *
 * Written entries are stored, not compressed: they're photos, which don't shrink. Sizes, offsets and counts past
 * what the original format holds use its Zip64 fields. No imports from the app here: db.ts needs the reading half.
 */
import { closeSync, fstatSync, openSync, readSync, writeSync } from 'node:fs';
import { open, stat, type FileHandle } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import { Inflate } from 'fflate';

const CHUNK = 1024 * 1024;
const MAX16 = 0xffff;
const MAX32 = 0xffffffff;

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const END64 = 0x06064b50;
const END64_LOCATOR = 0x07064b50;

/** A file on disk, or data made as it's written. A file that's gone by the time its turn comes is left out. */
export type ZipSource = { name: string; path: string } | { name: string; data: AsyncIterable<Uint8Array> };

interface Written { name: Buffer; crc: number; size: number; offset: number; time: number; date: number }

/* ---------- writing ---------- */

async function writeAll(to: FileHandle, bytes: Uint8Array, position: number) {
	for (let done = 0; done < bytes.length; ) done += (await to.write(bytes, done, bytes.length - done, position + done)).bytesWritten;
}

function dosTime(d: Date) {
	return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

function localHeader(e: Written, zip64: boolean) {
	const b = Buffer.alloc(30);
	b.writeUInt32LE(LOCAL, 0);
	b.writeUInt16LE(zip64 ? 45 : 20, 4);
	b.writeUInt16LE(0x0800, 6); // names are UTF-8
	b.writeUInt16LE(e.time, 10);
	b.writeUInt16LE(e.date, 12);
	b.writeUInt32LE(e.crc, 14);
	b.writeUInt32LE(zip64 ? MAX32 : e.size, 18);
	b.writeUInt32LE(zip64 ? MAX32 : e.size, 22);
	b.writeUInt16LE(e.name.length, 26);
	b.writeUInt16LE(zip64 ? 20 : 0, 28);
	return Buffer.concat([b, e.name, zip64 ? zip64Extra([e.size, e.size]) : Buffer.alloc(0)]);
}

function zip64Extra(values: number[]) {
	const b = Buffer.alloc(4 + values.length * 8);
	b.writeUInt16LE(1, 0);
	b.writeUInt16LE(values.length * 8, 2);
	values.forEach((v, i) => b.writeBigUInt64LE(BigInt(v), 4 + i * 8));
	return b;
}

function centralHeader(e: Written) {
	const big = [...(e.size >= MAX32 ? [e.size, e.size] : []), ...(e.offset >= MAX32 ? [e.offset] : [])];
	const extra = big.length ? zip64Extra(big) : Buffer.alloc(0);
	const b = Buffer.alloc(46);
	b.writeUInt32LE(CENTRAL, 0);
	b.writeUInt16LE(big.length ? 45 : 20, 4);
	b.writeUInt16LE(big.length ? 45 : 20, 6);
	b.writeUInt16LE(0x0800, 8);
	b.writeUInt16LE(e.time, 12);
	b.writeUInt16LE(e.date, 14);
	b.writeUInt32LE(e.crc, 16);
	b.writeUInt32LE(Math.min(e.size, MAX32), 20);
	b.writeUInt32LE(Math.min(e.size, MAX32), 24);
	b.writeUInt16LE(e.name.length, 28);
	b.writeUInt16LE(extra.length, 30);
	b.writeUInt32LE(Math.min(e.offset, MAX32), 42);
	return Buffer.concat([b, e.name, extra]);
}

function endRecords(count: number, size: number, offset: number) {
	const parts: Buffer[] = [];
	if (count >= MAX16 || size >= MAX32 || offset >= MAX32) {
		const b = Buffer.alloc(56 + 20);
		b.writeUInt32LE(END64, 0);
		b.writeBigUInt64LE(44n, 4);
		b.writeUInt16LE(45, 12);
		b.writeUInt16LE(45, 14);
		b.writeBigUInt64LE(BigInt(count), 24);
		b.writeBigUInt64LE(BigInt(count), 32);
		b.writeBigUInt64LE(BigInt(size), 40);
		b.writeBigUInt64LE(BigInt(offset), 48);
		b.writeUInt32LE(END64_LOCATOR, 56);
		b.writeBigUInt64LE(BigInt(offset + size), 64);
		b.writeUInt32LE(1, 72);
		parts.push(b);
	}
	const b = Buffer.alloc(22);
	b.writeUInt32LE(END, 0);
	b.writeUInt16LE(Math.min(count, MAX16), 8);
	b.writeUInt16LE(Math.min(count, MAX16), 10);
	b.writeUInt32LE(Math.min(size, MAX32), 12);
	b.writeUInt32LE(Math.min(offset, MAX32), 16);
	return Buffer.concat([...parts, b]);
}

async function* chunksOf(from: FileHandle, buffer: Buffer): AsyncGenerator<Uint8Array> {
	for (;;) {
		const { bytesRead } = await from.read(buffer, 0, buffer.length, null);
		if (!bytesRead) return;
		yield buffer.subarray(0, bytesRead);
	}
}

/** Write a new zip file. On failure what was written stays, so write to a temporary name and rename it when done. */
export async function writeZip(path: string, sources: Iterable<ZipSource> | AsyncIterable<ZipSource>): Promise<void> {
	const out = await open(path, 'wx');
	const buffer = Buffer.allocUnsafe(CHUNK);
	const written: Written[] = [];
	let at = 0;
	try {
		for await (const s of sources) {
			let file: FileHandle | null = null;
			try {
				if ('path' in s) {
					file = await open(s.path, 'r').catch((e: NodeJS.ErrnoException) => {
						if (e.code === 'ENOENT') return null;
						throw e;
					});
					if (!file) continue;
				}
				const info = await file?.stat();
				if (info && !info.isFile()) continue;
				// Its header comes before its data, so whether it needs the large fields is settled by its size now.
				const zip64 = !!info && info.size > MAX32 - 64 * CHUNK;
				const e: Written = { name: Buffer.from(s.name, 'utf8'), crc: 0, size: 0, offset: at, ...dosTime(info?.mtime ?? new Date()) };
				at += localHeader(e, zip64).length;
				for await (const chunk of file ? chunksOf(file, buffer) : (s as { data: AsyncIterable<Uint8Array> }).data) {
					e.crc = crc32(chunk, e.crc);
					await writeAll(out, chunk, at);
					at += chunk.length;
					e.size += chunk.length;
				}
				if (!zip64 && e.size >= MAX32) throw new Error(`${s.name} is too large for the zip file`);
				await writeAll(out, localHeader(e, zip64), e.offset);
				written.push(e);
			} finally {
				await file?.close();
			}
		}
		const start = at;
		let pending: Buffer[] = [];
		let size = 0;
		const flush = async () => {
			const b = Buffer.concat(pending);
			pending = [];
			size = 0;
			await writeAll(out, b, at);
			at += b.length;
		};
		for (const e of written) {
			const h = centralHeader(e);
			pending.push(h);
			if ((size += h.length) > CHUNK) await flush();
		}
		await flush();
		await writeAll(out, endRecords(written.length, at - start, start), at);
		await out.sync();
	} finally {
		await out.close();
	}
}

/* ---------- reading ---------- */

export interface ZipEntry { name: string; method: number; compressed: number; size: number; offset: number }

const NOT_A_ZIP = 'Not a zip file, or an incomplete one';

function readAt(fd: number, position: number, length: number): Buffer {
	const b = Buffer.alloc(length);
	let done = 0;
	while (done < length) {
		const n = readSync(fd, b, done, length - done, position + done);
		if (!n) throw new Error(NOT_A_ZIP);
		done += n;
	}
	return b;
}

/** Where the list of entries is, from the record every zip ends with. Throws when there's none: a file cut short. */
function directory(fd: number, fileSize: number) {
	const length = Math.min(fileSize, 22 + MAX16);
	const tail = readAt(fd, fileSize - length, length);
	let i = tail.length - 22;
	while (i >= 0 && !(tail.readUInt32LE(i) === END && i + 22 + tail.readUInt16LE(i + 20) === tail.length)) i--;
	if (i < 0) throw new Error(NOT_A_ZIP);
	let count = tail.readUInt16LE(i + 10);
	let size = tail.readUInt32LE(i + 12);
	let offset = tail.readUInt32LE(i + 16);
	const end = fileSize - length + i;
	if ((count === MAX16 || size === MAX32 || offset === MAX32) && end >= 20) {
		const locator = readAt(fd, end - 20, 20);
		if (locator.readUInt32LE(0) === END64_LOCATOR) {
			const at = Number(locator.readBigUInt64LE(8));
			if (at + 56 > end) throw new Error(NOT_A_ZIP);
			const big = readAt(fd, at, 56);
			if (big.readUInt32LE(0) !== END64) throw new Error(NOT_A_ZIP);
			count = Number(big.readBigUInt64LE(32));
			size = Number(big.readBigUInt64LE(40));
			offset = Number(big.readBigUInt64LE(48));
		}
	}
	if (offset + size > end) throw new Error(NOT_A_ZIP);
	return { count, size, offset };
}

function entriesOf(fd: number, fileSize: number): ZipEntry[] {
	const dir = directory(fd, fileSize);
	const b = readAt(fd, dir.offset, dir.size);
	const out: ZipEntry[] = [];
	for (let i = 0, n = 0; n < dir.count; n++) {
		if (i + 46 > b.length || b.readUInt32LE(i) !== CENTRAL) throw new Error(NOT_A_ZIP);
		const [nameLength, extraLength, commentLength] = [b.readUInt16LE(i + 28), b.readUInt16LE(i + 30), b.readUInt16LE(i + 32)];
		const e: ZipEntry = {
			name: b.toString('utf8', i + 46, i + 46 + nameLength),
			method: b.readUInt16LE(i + 10), compressed: b.readUInt32LE(i + 20), size: b.readUInt32LE(i + 24), offset: b.readUInt32LE(i + 42)
		};
		const extraEnd = Math.min(b.length, i + 46 + nameLength + extraLength);
		for (let x = i + 46 + nameLength; x + 4 <= extraEnd; x += 4 + b.readUInt16LE(x + 2)) {
			if (b.readUInt16LE(x) !== 1) continue;
			let v = x + 4;
			const next = () => {
				if (v + 8 > extraEnd) throw new Error(NOT_A_ZIP);
				return Number(b.readBigUInt64LE((v += 8) - 8));
			};
			if (e.size === MAX32) e.size = next();
			if (e.compressed === MAX32) e.compressed = next();
			if (e.offset === MAX32) e.offset = next();
			break;
		}
		if (e.offset + 30 + e.compressed > dir.offset) throw new Error(NOT_A_ZIP);
		out.push(e);
		i += 46 + nameLength + extraLength + commentLength;
	}
	return out;
}

/** An entry's data, a piece at a time, until `take` returns false. */
function readEntry(fd: number, e: ZipEntry, take: (chunk: Uint8Array) => boolean | void) {
	const head = readAt(fd, e.offset, 30);
	if (head.readUInt32LE(0) !== LOCAL) throw new Error(NOT_A_ZIP);
	let at = e.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
	let left = e.compressed;
	let more = true;
	const pass = (chunk: Uint8Array) => { if (more && chunk.length && take(chunk) === false) more = false; };
	const inflate = e.method === 8 ? new Inflate(pass) : null;
	if (!inflate && e.method !== 0) throw new Error(`${e.name} is compressed in a way Ladlewell can’t read`);
	while (left > 0 && more) {
		const chunk = readAt(fd, at, Math.min(CHUNK, left));
		at += chunk.length;
		left -= chunk.length;
		if (inflate) inflate.push(chunk, left === 0);
		else pass(chunk);
	}
}

/** Open a zip file to read. Everything here is synchronous: a restore runs before the server does anything else. */
export function openZip(path: string) {
	const fd = openSync(path, 'r');
	try {
		const entries = entriesOf(fd, fstatSync(fd).size);
		return {
			entries,
			/** The first bytes of an entry. */
			head(e: ZipEntry, length: number): Buffer {
				const parts: Uint8Array[] = [];
				let have = 0;
				readEntry(fd, e, (c) => { parts.push(c); return (have += c.length) < length; });
				return Buffer.concat(parts).subarray(0, length);
			},
			extract(e: ZipEntry, to: string) {
				const out = openSync(to, 'w');
				try {
					readEntry(fd, e, (c) => { for (let done = 0; done < c.length; ) done += writeSync(out, c, done, c.length - done); });
				} finally {
					closeSync(out);
				}
			},
			close: () => closeSync(fd)
		};
	} catch (e) {
		closeSync(fd);
		throw e;
	}
}

/** Whether a zip file was written to its end. */
export function isWholeZip(path: string): boolean {
	const fd = openSync(path, 'r');
	try {
		directory(fd, fstatSync(fd).size);
		return true;
	} catch {
		return false;
	} finally {
		closeSync(fd);
	}
}

/** Files of a kind left behind by something that never finished, older than a day. */
export async function staleFiles(paths: string[]): Promise<string[]> {
	const times = await Promise.all(paths.map((p) => stat(p).then((s) => s.mtimeMs, () => Infinity)));
	return paths.filter((_, i) => Date.now() - times[i] > 86400_000);
}
