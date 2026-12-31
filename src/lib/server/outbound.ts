/**
 * Requests Ladlewell makes to addresses people type in: webhooks, recipe actions that POST, recipe
 * pages and photos it downloads, and a Mealie server it imports from.
 *
 * The guard: only http(s), and never localhost or loopback, link-local addresses (which include
 * cloud metadata at 169.254.169.254), "any" or multicast addresses. POSTs don't follow redirects;
 * downloads follow a few, each checked like the first address. Every address a
 * name resolves to is checked at connect time, so a name can't pass the check and then point elsewhere.
 * Home networks (192.168.x.x, 10.x.x.x…) stay reachable for things like Home Assistant, unless
 * LADLEWELL_BLOCK_PRIVATE_NETWORKS=true. An admin's Mealie import may also reach this machine
 * (`loopback`), where a Mealie often runs, unless that setting is on; the rest of the guard holds for it too. Members'
 * reaches public addresses only (`publicOnly`).
 */
import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type RequestOptions } from 'node:http';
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

function blockedV4([a, b]: number[], strict: boolean, loopback: boolean): boolean {
	if (a === 0) return true; // "this network"
	if (a === 127) return !loopback;
	if (a === 169 && b === 254) return true; // link-local, cloud metadata
	if (a >= 224) return true; // multicast, reserved, broadcast
	if (strict && (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127))) return true;
	return false;
}

/**
 * True when Ladlewell must not connect to this IP address. Anything that isn't an IP address is blocked. `loopback`
 * lets this machine's own through, but not when home networks are blocked too.
 */
export function isBlockedAddress(ip: string, strict = blockPrivate(), loopback = false): boolean {
	const self = loopback && !strict;
	const four = v4(ip);
	if (four) return blockedV4(four, strict, self);
	const g = v6(ip);
	if (!g) return true;
	if (g.every((x) => x === 0)) return true; // ::
	if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return !self; // ::1
	// IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible: judge the IPv4 address.
	if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return blockedV4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255], strict, self);
	if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local
	if ((g[0] & 0xff00) === 0xff00) return true; // multicast
	if (g[0] === 0xfd00 && g[1] === 0x0ec2) return true; // AWS metadata (fd00:ec2::254)
	if (strict && (g[0] & 0xfe00) === 0xfc00) return true; // unique local
	// Addresses that stand for an IPv4 one a gateway goes on to: judged by that. This machine is never meant.
	if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return blockedV4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255], strict, false); // NAT64
	if (g[0] === 0x2002) return blockedV4([g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255], strict, false); // 6to4
	if (g[0] === 0x64 && g[1] === 0xff9b) return true; // a network's own NAT64, where the IPv4 address can be anywhere
	if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
	return false;
}

export class BlockedAddressError extends Error {}

/** A URL people may point Ladlewell at: http(s) only, no credentials, and not an address it refuses. */
export function checkOutboundUrl(raw: string, loopback = false, publicOnly = false): URL {
	const strict = publicOnly || undefined;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new BlockedAddressError('Not a valid address');
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedAddressError('Only http:// and https:// addresses can be used');
	if (url.username || url.password) throw new BlockedAddressError('Addresses can’t contain a user name or password');
	const host = url.hostname.replace(/^\[|\]$/g, '');
	if ((host === 'localhost' || host.endsWith('.localhost')) && isBlockedAddress('127.0.0.1', strict, loopback)) throw new BlockedAddressError('Ladlewell won’t send requests to itself');
	if (isIP(host) && isBlockedAddress(host, strict, loopback)) throw new BlockedAddressError(`Ladlewell won’t send requests to ${host}`);
	return url;
}

/** DNS lookup that refuses names resolving to a blocked address (checked for every address returned). */
const guardedLookup = (loopback: boolean, publicOnly: boolean) => (hostname: string, options: object, cb: (...args: any[]) => void) => {
	dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
		if (err) return cb(err);
		const list = addresses as LookupAddress[];
		const bad = list.find((a) => isBlockedAddress(a.address, publicOnly || undefined, loopback));
		if (bad || !list.length) return cb(new BlockedAddressError(`${hostname} points to an address Ladlewell won’t send requests to`));
		if ((options as { all?: boolean }).all) cb(null, list);
		else cb(null, list[0].address, list[0].family);
	});
};

type Answer = { status: number; headers: IncomingHttpHeaders; body: Buffer };

/**
 * One request through the guard. `timeoutMs` bounds the whole exchange, answer included. `read` picks what to do with
 * the body once the headers are in: `skip` it, or keep up to `keep` bytes, the rest being dropped or (`strict`) an error.
 */
function exchange(
	url: URL,
	options: { method: string; headers: Record<string, string | number>; timeoutMs: number; payload?: Buffer; loopback?: boolean; publicOnly?: boolean; read: (res: IncomingMessage) => 'skip' | { keep: number; strict: boolean } }
): Promise<Answer> {
	const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
	const { method, headers, timeoutMs, payload } = options;
	return new Promise((resolve, reject) => {
		let settled = false;
		const finish = (fn: () => void) => {
			if (settled) return;
			settled = true;
			clearTimeout(deadline);
			fn();
		};
		// The socket timeout only notices silence; this bounds the whole exchange.
		const deadline = setTimeout(() => {
			finish(() => reject(new Error('Timed out')));
			req.destroy();
		}, timeoutMs);
		const req = send(url, { method, headers, lookup: guardedLookup(!!options.loopback, !!options.publicOnly) as RequestOptions['lookup'], timeout: timeoutMs }, (res) => {
			const answer = (body: Buffer) => finish(() => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
			const want = options.read(res);
			if (want === 'skip') {
				res.resume();
				answer(Buffer.alloc(0));
				req.destroy();
				return;
			}
			const chunks: Buffer[] = [];
			let size = 0;
			res.on('data', (c: Buffer) => {
				if (want.strict && size + c.length > want.keep) {
					finish(() => reject(new Error('The answer is too large')));
					req.destroy();
					return;
				}
				if (size < want.keep) chunks.push(c);
				size += c.length;
			});
			res.on('end', () => answer(Buffer.concat(chunks)));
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
		req.end(payload);
	});
}

const succeeded = (status: number) => status >= 200 && status < 300;

export interface OutboundResult {
	ok: boolean;
	status: number;
	/** The start of the answer, for showing what went wrong */
	body: string;
}

/** POST JSON to a URL through the guard. Redirects are not followed. Throws on a blocked address or network error. */
export async function postJson(raw: string, payload: unknown, opts: { timeoutMs?: number; userAgent?: string } = {}): Promise<OutboundResult> {
	const url = checkOutboundUrl(raw);
	const data = Buffer.from(JSON.stringify(payload));
	const { status, body } = await exchange(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'content-length': data.length, 'user-agent': opts.userAgent ?? 'Ladlewell' },
		timeoutMs: opts.timeoutMs ?? 10000,
		payload: data,
		read: () => ({ keep: 4096, strict: false })
	});
	return { ok: succeeded(status), status, body: body.toString('utf8').slice(0, 500) };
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
const redirects = (status: number | undefined, headers: IncomingHttpHeaders) => REDIRECTS.has(status ?? 0) && !!headers.location;

/**
 * GET a URL through the guard, following up to `maxRedirects` redirects (each checked like the first).
 * Stops with an error past `maxBytes` or `timeoutMs` for the whole exchange. Throws on a blocked address.
 * With `publicOnly`, home-network addresses are refused whatever the server's setting.
 * An `authorization` header goes no further than the server it was meant for.
 */
export async function download(
	raw: string,
	opts: { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number; maxRedirects?: number; loopback?: boolean; publicOnly?: boolean } = {}
): Promise<Download> {
	const end = Date.now() + (opts.timeoutMs ?? 20_000);
	let url = checkOutboundUrl(raw, opts.loopback, opts.publicOnly);
	let sent = opts.headers;
	for (let hops = 0; ; hops++) {
		// Bodies are read as sent, so ask for them uncompressed.
		const { status, headers, body } = await exchange(url, {
			method: 'GET',
			headers: { 'accept-encoding': 'identity', ...sent },
			timeoutMs: Math.max(1, end - Date.now()),
			loopback: opts.loopback,
			publicOnly: opts.publicOnly,
			read: (res) => (redirects(res.statusCode, res.headers) ? 'skip' : { keep: opts.maxBytes ?? 10 * 1024 * 1024, strict: true })
		});
		if (redirects(status, headers)) {
			if (hops >= (opts.maxRedirects ?? 5)) throw new Error('Too many redirects');
			const next = checkOutboundUrl(new URL(headers.location!, url).href, opts.loopback, opts.publicOnly);
			if (next.origin !== url.origin && sent) sent = Object.fromEntries(Object.entries(sent).filter(([k]) => k.toLowerCase() !== 'authorization'));
			url = next;
			continue;
		}
		return { ok: succeeded(status), status, url: url.href, contentType: String(headers['content-type'] ?? ''), body };
	}
}
