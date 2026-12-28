import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const zip = promisify(gzip);
const TEXT = /^(?:text\/|image\/svg\+xml|application\/(?:[\w.-]+\+)?(?:json|javascript|xml))/i;
/** Below about one packet, there's nothing to gain. */
const MIN_BYTES = 1024;

/** Whether an Accept-Encoding header takes gzip ("gzip;q=0" says no). */
export function takesGzip(header: string | null): boolean {
	const weight = new Map((header ?? '').toLowerCase().split(',').map((part) => {
		const [name, ...params] = part.split(';').map((s) => s.trim());
		const q = params.find((p) => p.startsWith('q='));
		return [name, q ? Number(q.slice(2)) : 1] as const;
	}));
	return (weight.get('gzip') ?? weight.get('*') ?? 0) > 0;
}

/**
 * Pages, their data and API answers, gzipped. The app's own files are compressed when it's built, photos and
 * archives already are, and a download that says its length keeps it.
 */
export async function compress(request: Request, res: Response): Promise<Response> {
	if (!res.body || !TEXT.test(res.headers.get('content-type') ?? '') || res.headers.has('content-encoding') || res.headers.has('content-range')) return res;
	if (/attachment/i.test(res.headers.get('content-disposition') ?? '') || /no-transform/i.test(res.headers.get('cache-control') ?? '')) return res;
	const headers = new Headers(res.headers);
	if (!/accept-encoding|\*/i.test(headers.get('vary') ?? '')) headers.append('vary', 'Accept-Encoding');
	const init = { status: res.status, statusText: res.statusText, headers };
	if (request.method === 'HEAD' || !takesGzip(request.headers.get('accept-encoding'))) return new Response(res.body, init);
	const plain = Buffer.from(await res.arrayBuffer());
	if (plain.length < MIN_BYTES) return new Response(plain, init);
	const small = await zip(plain, { level: 6 });
	headers.set('content-encoding', 'gzip');
	headers.set('content-length', String(small.length));
	// The same page, but not byte for byte.
	const etag = headers.get('etag');
	if (etag && !etag.startsWith('W/')) headers.set('etag', `W/${etag}`);
	return new Response(small, init);
}
