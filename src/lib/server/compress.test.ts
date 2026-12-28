import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { compress, takesGzip } from './compress';

const ask = (encoding = 'gzip, deflate, br', method = 'GET') => new Request('http://x.test/', { method, headers: { 'accept-encoding': encoding } });
const page = 'Ladlewell '.repeat(500);
const html = (headers: Record<string, string> = {}, body: string | null = page, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html', ...headers } });

describe('compress', () => {
	it('gzips text and keeps what the answer said', async () => {
		const res = await compress(ask(), html({ etag: '"abc"', vary: 'Cookie' }, page, 404));
		const bytes = Buffer.from(await res.arrayBuffer());
		expect(bytes.length).toBeLessThan(page.length / 5);
		expect(gunzipSync(bytes).toString()).toBe(page);
		expect([res.status, res.headers.get('content-encoding'), res.headers.get('content-length'), res.headers.get('etag'), res.headers.get('vary')])
			.toEqual([404, 'gzip', String(bytes.length), 'W/"abc"', 'Cookie, Accept-Encoding']);
	});

	it.each([
		['a client that doesn’t take it', ask('br'), html()],
		['something small', ask(), html({}, 'hi')],
		['a photo', ask(), html({ 'content-type': 'image/webp' })],
		['a download', ask(), html({ 'content-disposition': 'attachment; filename="a.json"' })],
		['what is compressed already', ask(), html({ 'content-encoding': 'br' })],
		['no body', ask(), html({}, null, 304)]
	])('leaves %s alone', async (_, req, res) => {
		const was = res.headers.get('content-encoding');
		const text = await res.clone().text();
		const out = await compress(req, res);
		expect(out.headers.get('content-encoding')).toBe(was);
		expect(await out.text()).toBe(text);
	});

	it('reads Accept-Encoding', () => {
		expect(['gzip', 'br;q=1.0, gzip;q=0.8', '*'].map(takesGzip)).toEqual([true, true, true]);
		expect([null, '', 'br', 'gzip;q=0', '*;q=0', 'gzip;q=0, *'].map(takesGzip)).toEqual([false, false, false, false, false, false]);
	});
});
