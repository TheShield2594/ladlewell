import { describe, expect, it } from 'vitest';
import { limitBody } from './body-limit';

const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request('http://x.test/login', { method: 'POST', body, headers, duplex: 'half' } as RequestInit);
const chunked = (sizes: number[]) =>
	new ReadableStream<Uint8Array>({
		start(c) {
			for (const n of sizes) c.enqueue(new Uint8Array(n));
			c.close();
		}
	});

describe('limitBody', () => {
	it('passes requests without a body and small bodies through', async () => {
		const get = new Request('http://x.test/');
		expect(limitBody(get, 10)).toBe(get);
		expect(await limitBody(post('email=a'), 10)!.text()).toBe('email=a');
	});

	it('refuses a body whose declared length is over the limit before reading it', () => {
		expect(limitBody(post('x'.repeat(11), { 'content-length': '11' }), 10)).toBeNull();
	});

	it('stops a chunked body once it passes the limit', async () => {
		expect((await limitBody(post(chunked([4, 4])), 10)!.arrayBuffer()).byteLength).toBe(8);
		await expect(limitBody(post(chunked([6, 6])), 10)!.arrayBuffer()).rejects.toThrow();
	});
});
