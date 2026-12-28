/**
 * Requests Ladlewell makes to addresses people type in: webhooks, recipe actions that POST, and
 * recipe pages and photos it downloads.
 *
 * The guard: only http(s), and never localhost or loopback, link-local addresses (which include
 * cloud metadata at 169.254.169.254), "any" or multicast addresses. POSTs don't follow redirects;
 * downloads follow a few, each checked like the first address. Every address a
 * name resolves to is checked at connect time, so a name can't pass the check and then point elsewhere.
 * Home networks (192.168.x.x, 10.x.x.x…) stay reachable for things like Home Assistant, unless
 * LADLEWELL_BLOCK_PRIVATE_NETWORKS=true.
 */
import { request as httpRequest, type RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import { envFlag } from './json';

/** Blocks home networks unless the operator asks for it with LADLEWELL_BLOCK_PRIVATE_NETWORKS
 *  (1/true/yes/on, like every other flag). */
const blockPrivate = () => envFlag('LADLEWELL_BLOCK_PRIVATE_NETWORKS');

function v4(ip: string): number[] | null {
	const p = ip.split('.').map(Number);
	return p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? p : null;
}

/** Expand an IPv6 address to eight 16-bit groups (with an embedded IPv4 tail converted). */
function v6(ip: string): number[] | null {
	let s = ip.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
	const tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
	if (tail) {
		const p = v4(tail[1]);
		if (!p) return null;
		s = s.slice(0, -tail[1].length) + `${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
	}
	const halves = s.split('::');
	if (halves.length > 2) return null;
	const part = (x: string) => (x ? x.split(':').map((h) => parseInt(h, 16)) : []);
	const head = part(halves[0]);
	const rest = halves.length === 2 ? part(halves[1]) : [];
	const fill = 8 - head.length - rest.length;
	if (halves.length === 1 ? head.length !== 8 : fill < 0) return null;
	const out = [...head, ...Array(halves.length === 2 ? fill : 0).fill(0), ...rest];
	return out.length === 8 && out.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? out : null;
}

function blockedV4([a, b]: number[], strict: boolean): boolean {
	if (a === 0 || a === 127) return true; // "this network", loopback
	if (a === 169 && b === 254) return true; // link-local, cloud metadata
	if (a >= 224) return true; // multicast, reserved, broadcast
	if (strict && (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127))) return true;
	return false;
}

/** True when Ladlewell must not connect to this IP address. Anything that isn't an IP address is blocked. */
export function isBlockedAddress(ip: string, strict = blockPrivate()): boolean {
	const four = v4(ip);
	if (four) return blockedV4(four, strict);
	const g = v6(ip);
	if (!g) return true;
	if (g.every((x) => x === 0)) return true; // ::
	if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
	// IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible: judge the IPv4 address.
	if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return blockedV4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255], strict);
	if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local
	if ((g[0] & 0xff00) === 0xff00) return true; // multicast
	if (g[0] === 0xfd00 && g[1] === 0x0ec2) return true; // AWS metadata (fd00:ec2::254)
	if (strict && (g[0] & 0xfe00) === 0xfc00) return true; // unique local
	return false;
}

export class BlockedAddressError extends Error {}

/** A URL people may point Ladlewell at: http(s) only, no credentials, and not an address it refuses. */
export function checkOutboundUrl(raw: string): URL {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new BlockedAddressError('Not a valid address');
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedAddressError('Only http:// and https:// addresses can be used');
	if (url.username || url.password) throw new BlockedAddressError('Addresses can’t contain a user name or password');
	const host = url.hostname.replace(/^\[|\]$/g, '');
	if (host === 'localhost' || host.endsWith('.localhost')) throw new BlockedAddressError('Ladlewell won’t send requests to itself');
	if (isIP(host) && isBlockedAddress(host)) throw new BlockedAddressError(`Ladlewell won’t send requests to ${host}`);
	return url;
}

/** DNS lookup that refuses names resolving to a blocked address (checked for every address returned). */
function guardedLookup(hostname: string, options: object, cb: (...args: any[]) => void) {
	dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
		if (err) return cb(err);
		const list = addresses as LookupAddress[];
		const bad = list.find((a) => isBlockedAddress(a.address));
		if (bad || !list.length) return cb(new BlockedAddressError(`${hostname} points to an address Ladlewell won’t send requests to`));
		if ((options as { all?: boolean }).all) cb(null, list);
		else cb(null, list[0].address, list[0].family);
	});
}

export interface OutboundResult {
	ok: boolean;
	status: number;
	/** The start of the answer, for showing what went wrong */
	body: string;
}

/** POST JSON to a URL through the guard. Redirects are not followed. Throws on a blocked address or network error. */
export function postJson(raw: string, payload: unknown, opts: { timeoutMs?: number; userAgent?: string } = {}): Promise<OutboundResult> {
	const url = checkOutboundUrl(raw);
	const data = Buffer.from(JSON.stringify(payload));
	const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
	const options: RequestOptions = {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'content-length': data.length, 'user-agent': opts.userAgent ?? 'Ladlewell' },
		lookup: guardedLookup as RequestOptions['lookup'],
		timeout: opts.timeoutMs ?? 10000
	};
	const deadlineMs = opts.timeoutMs ?? 10000;
	return new Promise((resolve, reject) => {
		let settled = false;
		const finish = (fn: () => void) => {
			if (settled) return;
			settled = true;
			clearTimeout(deadline);
			fn();
		};
		// The socket timeout only notices silence; this bounds the whole exchange, answer included.
		const deadline = setTimeout(() => {
			finish(() => reject(new Error('Timed out')));
			req.destroy();
		}, deadlineMs);
		const req = send(url, options, (res) => {
			const chunks: Buffer[] = [];
			let size = 0;
			res.on('data', (c: Buffer) => {
				if (size < 4096) chunks.push(c);
				size += c.length;
			});
			res.on('end', () => {
				const status = res.statusCode ?? 0;
				finish(() => resolve({ ok: status >= 200 && status < 300, status, body: Buffer.concat(chunks).toString('utf8').slice(0, 500) }));
			});
			res.on('error', (e) => finish(() => reject(e)));
		});
		req.on('timeout', () => req.destroy(new Error('Timed out')));
		req.on('error', (e) => finish(() => reject(e)));
		// A "101 Switching Protocols" answer skips the response callback; treat it as a failure.
		req.on('upgrade', (res, socket) => {
			socket.destroy();
			finish(() => reject(new Error(`The server answered ${res.statusCode ?? 101}`)));
		});
		req.on('close', () => finish(() => reject(new Error('The connection closed without an answer'))));
		req.end(data);
	});
}

export interface Download {
	ok: boolean;
	status: number;
	/** Where the answer came from, after redirects */
	url: string;
	contentType: string;
	body: Buffer;
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/**
 * GET a URL through the guard, following up to `maxRedirects` redirects (each checked like the first).
 * Stops with an error past `maxBytes` or `timeoutMs` for the whole exchange. Throws on a blocked address.
 */
export async function download(
	raw: string,
	opts: { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number; maxRedirects?: number } = {}
): Promise<Download> {
	const end = Date.now() + (opts.timeoutMs ?? 20_000);
	let url = checkOutboundUrl(raw);
	for (let hops = 0; ; hops++) {
		// Bodies are read as sent, so ask for them uncompressed.
		const res = await getOnce(url, { 'accept-encoding': 'identity', ...opts.headers }, Math.max(1, end - Date.now()), opts.maxBytes ?? 10 * 1024 * 1024);
		if (REDIRECTS.has(res.status) && res.location) {
			if (hops >= (opts.maxRedirects ?? 5)) throw new Error('Too many redirects');
			url = checkOutboundUrl(new URL(res.location, url).href);
			continue;
		}
		return { ok: res.status >= 200 && res.status < 300, status: res.status, url: url.href, contentType: res.contentType, body: res.body };
	}
}

function getOnce(url: URL, headers: Record<string, string>, timeoutMs: number, maxBytes: number) {
	const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
	return new Promise<{ status: number; location: string | null; contentType: string; body: Buffer }>((resolve, reject) => {
		let settled = false;
		const finish = (fn: () => void) => {
			if (settled) return;
			settled = true;
			clearTimeout(deadline);
			fn();
		};
		const deadline = setTimeout(() => {
			finish(() => reject(new Error('Timed out')));
			req.destroy();
		}, timeoutMs);
		const req = send(url, { method: 'GET', headers, lookup: guardedLookup as RequestOptions['lookup'], timeout: timeoutMs }, (res) => {
			const status = res.statusCode ?? 0;
			const meta = { status, location: res.headers.location ?? null, contentType: String(res.headers['content-type'] ?? '') };
			if (REDIRECTS.has(status) && meta.location) {
				res.resume();
				finish(() => resolve({ ...meta, body: Buffer.alloc(0) }));
				req.destroy();
				return;
			}
			const chunks: Buffer[] = [];
			let size = 0;
			res.on('data', (c: Buffer) => {
				size += c.length;
				if (size > maxBytes) {
					finish(() => reject(new Error('The answer is too large')));
					req.destroy();
					return;
				}
				chunks.push(c);
			});
			res.on('end', () => finish(() => resolve({ ...meta, body: Buffer.concat(chunks) })));
			res.on('error', (e) => finish(() => reject(e)));
		});
		req.on('timeout', () => req.destroy(new Error('Timed out')));
		req.on('error', (e) => finish(() => reject(e)));
		req.on('upgrade', (res, socket) => {
			socket.destroy();
			finish(() => reject(new Error(`The server answered ${res.statusCode ?? 101}`)));
		});
		req.on('close', () => finish(() => reject(new Error('The connection closed without an answer'))));
		req.end();
	});
}
