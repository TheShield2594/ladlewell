import { describe, expect, it } from 'vitest';
import { checkOutboundUrl, isBlockedAddress } from './outbound';

describe('isBlockedAddress', () => {
	it('blocks this server, link-local, any and multicast', () => {
		for (const ip of ['127.0.0.1', '127.8.9.10', '0.0.0.0', '169.254.169.254', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', 'fd00:ec2::254', 'not-an-ip'])
			expect(isBlockedAddress(ip, false), ip).toBe(true);
	});
	it('judges addresses that stand for an IPv4 one by that', () => {
		for (const ip of ['64:ff9b::7f00:1', '64:ff9b::169.254.169.254', '2002:7f00:1::', '2002:a9fe:a9fe::1', '64:ff9b:1::a00:1', '2001:0:4136:e378:8000:63bf:3fff:fdd2']) expect(isBlockedAddress(ip, false), ip).toBe(true);
		expect(isBlockedAddress('64:ff9b::7f00:1', false, true)).toBe(true);
		for (const ip of ['64:ff9b::a00:1', '2002:c0a8:1::']) expect([isBlockedAddress(ip, false), isBlockedAddress(ip, true)], ip).toEqual([false, true]);
		expect(isBlockedAddress('64:ff9b::93.184.216.34', true)).toBe(false);
	});
	it('refuses home networks where only public addresses will do', () => {
		expect(checkOutboundUrl('http://192.168.1.20/').href).toBe('http://192.168.1.20/');
		expect(() => checkOutboundUrl('http://192.168.1.20/', false, true)).toThrow('won’t send');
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
	it('blocks home networks when LADLEWELL_BLOCK_PRIVATE_NETWORKS is on, and only then', () => {
		for (const v of ['on', '1', 'true', 'yes']) {
			process.env.LADLEWELL_BLOCK_PRIVATE_NETWORKS = v;
			expect(isBlockedAddress('192.168.1.20'), v).toBe(true);
			expect(isBlockedAddress('93.184.216.34'), v).toBe(false);
		}
		delete process.env.LADLEWELL_BLOCK_PRIVATE_NETWORKS;
		expect(isBlockedAddress('192.168.1.20')).toBe(false);
	});
});

describe('with loopback allowed', () => {
	it('reaches this machine, and nothing else the guard refuses', () => {
		for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) expect(isBlockedAddress(ip, false, true), ip).toBe(false);
		for (const ip of ['0.0.0.0', '::', '169.254.169.254', 'fe80::1', '::ffff:169.254.169.254', 'fd00:ec2::254']) expect(isBlockedAddress(ip, false, true), ip).toBe(true);
		expect(checkOutboundUrl('http://localhost:9000', true).port).toBe('9000');
		expect(() => checkOutboundUrl('http://169.254.169.254/latest', true)).toThrow();
	});
	it('doesn’t when home networks are blocked too', () => {
		expect(isBlockedAddress('127.0.0.1', true, true)).toBe(true);
		process.env.LADLEWELL_BLOCK_PRIVATE_NETWORKS = '1';
		expect(() => checkOutboundUrl('http://localhost:9000', true)).toThrow(/itself/);
		delete process.env.LADLEWELL_BLOCK_PRIVATE_NETWORKS;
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

describe('download', async () => {
	const { createServer } = await import('node:http');
	const { networkInterfaces } = await import('node:os');
	const { download } = await import('./outbound');
	const host = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address;

	const serve = (handler: Parameters<typeof createServer>[1]) =>
		new Promise<{ url: string; close: () => void }>((resolve) => {
			const s = createServer(handler);
			s.listen(0, '0.0.0.0', () => resolve({ url: `http://${host}:${(s.address() as { port: number }).port}/`, close: () => s.close() }));
		});

	it('refuses this server and cloud metadata before connecting', async () => {
		await expect(download('http://127.0.0.1/x')).rejects.toThrow(/won’t send requests/);
		await expect(download('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(/won’t send requests/);
		await expect(download('http://localhost:9/x')).rejects.toThrow(/itself/);
	});

	it.skipIf(!host)('follows redirects to allowed addresses and reports where it ended', async () => {
		const s = await serve((req, res) => {
			if (req.url === '/') res.writeHead(302, { location: '/page' }).end();
			else res.writeHead(200, { 'content-type': 'text/html' }).end('<p>hi</p>');
		});
		await expect(download(s.url)).resolves.toMatchObject({ ok: true, status: 200, url: `${s.url}page`, contentType: 'text/html' });
		s.close();
	});

	it.skipIf(!host)('asks for an uncompressed answer', async () => {
		const s = await serve((req, res) => res.writeHead(200).end(String(req.headers['accept-encoding'])));
		await expect(download(s.url).then((r) => r.body.toString())).resolves.toBe('identity');
		s.close();
	});

	it.skipIf(!host)('won’t be redirected to a blocked address', async () => {
		const s = await serve((_req, res) => res.writeHead(301, { location: 'http://169.254.169.254/latest/meta-data/' }).end());
		await expect(download(s.url)).rejects.toThrow(/won’t send requests/);
		s.close();
	});

	it('may be allowed to reach this machine by name, but not to be sent on to cloud metadata', async () => {
		const s = await serve((req, res) => (req.url === '/' ? res.writeHead(200).end('here') : res.writeHead(302, { location: 'http://169.254.169.254/' }).end()));
		const local = s.url.replace(/\/\/[^:]+/, '//localhost');
		await expect(download(local, { loopback: true }).then((r) => r.body.toString())).resolves.toBe('here');
		await expect(download(`${local}away`, { loopback: true })).rejects.toThrow(/won’t send requests/);
		s.close();
	});

	it('keeps a token from the servers it’s redirected to', async () => {
		const seen: [string, string | undefined][] = [];
		const note = (name: string): Parameters<typeof createServer>[1] => (req, res) => {
			seen.push([name + req.url, req.headers.authorization]);
			if (req.url === '/') res.writeHead(302, { location: '/again' }).end();
			else if (req.url === '/again') res.writeHead(302, { location: `${local(b)}end` }).end();
			else res.writeHead(200).end();
		};
		const local = (s: { url: string }) => s.url.replace(/\/\/[^:]+/, '//127.0.0.1');
		const a = await serve(note('a')), b = await serve(note('b'));
		await download(local(a), { headers: { Authorization: 'Bearer tok' }, loopback: true });
		expect(seen).toEqual([['a/', 'Bearer tok'], ['a/again', 'Bearer tok'], ['b/end', undefined]]);
		a.close();
		b.close();
	});

	it.skipIf(!host)('keeps the page of a redirect that leads nowhere', async () => {
		const s = await serve((_req, res) => res.writeHead(302).end('<title>Moved</title>'));
		await expect(download(s.url)).resolves.toMatchObject({ ok: false, status: 302, body: Buffer.from('<title>Moved</title>') });
		s.close();
	});

	it.skipIf(!host)('stops at endless redirects and oversized answers', async () => {
		const s = await serve((req, res) => {
			if (req.url === '/big') res.writeHead(200).end(Buffer.alloc(2048));
			else res.writeHead(302, { location: '/' }).end();
		});
		await expect(download(s.url, { maxRedirects: 3 })).rejects.toThrow(/Too many redirects/);
		await expect(download(`${s.url}big`, { maxBytes: 1000 })).rejects.toThrow(/too large/);
		await expect(download(`${s.url}big`, { maxBytes: 4096 })).resolves.toMatchObject({ body: Buffer.alloc(2048) });
		s.close();
	});
});
