import { describe, expect, it } from 'vitest';
import { checkOutboundUrl, isBlockedAddress } from './outbound';

describe('isBlockedAddress', () => {
	it('blocks this server, link-local, any and multicast', () => {
		for (const ip of ['127.0.0.1', '127.8.9.10', '0.0.0.0', '169.254.169.254', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', 'fd00:ec2::254', 'not-an-ip'])
			expect(isBlockedAddress(ip, false), ip).toBe(true);
	});
	it('allows public and home-network addresses by default', () => {
		for (const ip of ['93.184.216.34', '192.168.1.20', '10.0.0.5', '172.16.0.1', '2606:4700::1111', 'fd12:3456::1', '::ffff:192.168.1.2'])
			expect(isBlockedAddress(ip, false), ip).toBe(false);
	});
	it('blocks home networks when asked to', () => {
		for (const ip of ['192.168.1.20', '10.0.0.5', '172.20.0.1', '100.64.0.1', 'fd12:3456::1', '::ffff:10.1.2.3'])
			expect(isBlockedAddress(ip, true), ip).toBe(true);
		expect(isBlockedAddress('172.32.0.1', true)).toBe(false);
	});
});

describe('checkOutboundUrl', () => {
	it('takes http(s) addresses', () => {
		expect(checkOutboundUrl('https://example.com/hook').hostname).toBe('example.com');
	});
	it('refuses other schemes, credentials, localhost and blocked IPs', () => {
		for (const u of ['file:///etc/passwd', 'ftp://example.com', 'https://user:pw@example.com', 'http://localhost:3000', 'http://127.0.0.1/', 'http://[::1]/', 'http://169.254.169.254/latest', 'nonsense'])
			expect(() => checkOutboundUrl(u), u).toThrow();
	});
});

describe('postJson', async () => {
	const { createServer } = await import('node:http');
	const { networkInterfaces } = await import('node:os');
	const { postJson } = await import('./outbound');
	// Loopback is refused, so the test server is reached on this machine's network address.
	const host = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address;

	const serve = (handler: Parameters<typeof createServer>[1]) =>
		new Promise<{ url: string; close: () => void }>((resolve) => {
			const s = createServer(handler);
			s.listen(0, '0.0.0.0', () => resolve({ url: `http://${host}:${(s.address() as { port: number }).port}/`, close: () => s.close() }));
		});

	it.skipIf(!host)('posts JSON and reports the status', async () => {
		const s = await serve((req, res) => { req.resume(); req.on('end', () => res.writeHead(201).end('made')); });
		await expect(postJson(s.url, { a: 1 })).resolves.toMatchObject({ ok: true, status: 201, body: 'made' });
		s.close();
	});

	it.skipIf(!host)('gives up on an answer that never ends', async () => {
		let timer: ReturnType<typeof setInterval> | undefined;
		const s = await serve((_req, res) => { res.writeHead(200); timer = setInterval(() => res.write('.'), 20); });
		await expect(postJson(s.url, {}, { timeoutMs: 300 })).rejects.toThrow(/Timed out/);
		clearInterval(timer);
		s.close();
	});

	it.skipIf(!host)('fails on a protocol upgrade instead of hanging', async () => {
		const { createServer: rawServer } = await import('node:net');
		const raw = rawServer((socket) => socket.once('data', () => socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n')));
		await new Promise<void>((r) => raw.listen(0, '0.0.0.0', () => r()));
		const url = `http://${host}:${(raw.address() as { port: number }).port}/`;
		await expect(postJson(url, {}, { timeoutMs: 2000 })).rejects.toThrow(/101/);
		raw.close();
	});
});
