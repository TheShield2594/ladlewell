import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import net from 'node:net';
import tls from 'node:tls';
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** What Site settings has saved. */
let saved: object | undefined;
vi.mock('./settings', () => ({ getSetting: (_k: string, f: unknown) => saved ?? f }));
const { sendMail, buildMessage, mailConfig, resetMailReady } = await import('./mail');

/** A tiny fake SMTP server: records commands and the DATA payload. */
function fakeServer(opts: { starttls?: { key: string; cert: string }; auth?: 'PLAIN' | 'LOGIN'; /** Sent along with the go-ahead for encryption, before there is any */ early?: string }) {
	const log: string[] = [];
	let data = '';
	const server = net.createServer((raw) => {
		let sock: net.Socket = raw;
		let inData = false;
		let buf = '';
		const say = (s: string) => sock.write(s + '\r\n');
		const ehlo = (secure: boolean) =>
			say(['250-fake', ...(opts.starttls && !secure ? ['250-STARTTLS'] : []), ...(opts.auth ? [`250-AUTH ${opts.auth}`] : []), '250 OK'].join('\r\n'));
		let secure = false;
		let loginStep = 0;
		const onData = (chunk: Buffer) => {
			buf += chunk.toString();
			let i;
			while ((i = buf.indexOf('\r\n')) >= 0) {
				const line = buf.slice(0, i);
				buf = buf.slice(i + 2);
				if (inData) {
					if (line === '.') {
						inData = false;
						say('250 queued');
					} else data += line + '\n';
					continue;
				}
				log.push(line);
				if (loginStep === 1) { loginStep = 2; say('334 UGFzc3dvcmQ6'); }
				else if (loginStep === 2) { loginStep = 0; say('235 ok'); }
				else if (line.startsWith('EHLO')) ehlo(secure);
				else if (line === 'STARTTLS' && opts.starttls) {
					sock.write(`220 go\r\n${opts.early ?? ''}`);
					sock.removeListener('data', onData);
					const t = new tls.TLSSocket(sock, { isServer: true, key: opts.starttls.key, cert: opts.starttls.cert });
					sock = t;
					secure = true;
					t.on('data', onData);
				} else if (line.startsWith('AUTH PLAIN')) say('235 ok');
				else if (line === 'AUTH LOGIN') { loginStep = 1; say('334 VXNlcm5hbWU6'); }
				else if (line === 'DATA') { inData = true; say('354 go'); }
				else if (line === 'QUIT') { say('221 bye'); sock.end(); }
				else say('250 ok');
			}
		};
		sock.on('data', onData);
		say('220 fake ESMTP');
	});
	return new Promise<{ port: number; log: string[]; data: () => string; close: () => void }>((res) =>
		server.listen(0, '127.0.0.1', () => res({ port: (server.address() as net.AddressInfo).port, log, data: () => data, close: () => server.close() }))
	);
}

const cfg = (port: number, more = {}) => ({ host: '127.0.0.1', port, security: 'none' as const, user: '', password: '', from: 'Ladlewell <a@b.test>', ...more });
const decode = (raw: string) => Buffer.from(raw.split('\n\n').slice(1).join('').replace(/\s/g, ''), 'base64').toString();

describe('mail', () => {
	let tlsFiles: { key: string; cert: string };
	beforeAll(() => {
		const dir = mkdtempSync(join(tmpdir(), 'lw-mail-'));
		execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -days 1 -subj /CN=127.0.0.1`, { stdio: 'ignore' });
		tlsFiles = { key: readFileSync(`${dir}/k.pem`, 'utf8'), cert: readFileSync(`${dir}/c.pem`, 'utf8') };
		process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
	});
	afterAll(() => delete process.env.NODE_TLS_REJECT_UNAUTHORIZED);

	it('sends a plain message with AUTH PLAIN', async () => {
		const s = await fakeServer({ auth: 'PLAIN' });
		await sendMail({ to: 'Sam <sam@x.test>', subject: 'Héllo', text: 'line one\n.dot line\n' }, cfg(s.port, { user: 'u', password: 'p' }));
		s.close();
		expect(s.log).toContain(`AUTH PLAIN ${Buffer.from('\0u\0p').toString('base64')}`);
		expect(s.log).toContain('MAIL FROM:<a@b.test>');
		expect(s.log).toContain('RCPT TO:<sam@x.test>');
		expect(s.data()).toMatch(/Subject: =\?UTF-8\?B\?/);
		expect(decode(s.data())).toContain('..dot line');
	});

	it('upgrades with STARTTLS and logs in with AUTH LOGIN', async () => {
		const s = await fakeServer({ starttls: tlsFiles, auth: 'LOGIN' });
		await sendMail({ to: 'sam@x.test', subject: 'Hi', text: 'secure' }, cfg(s.port, { security: 'starttls', user: 'u', password: 'p' }));
		s.close();
		expect(s.log.filter((l) => l.startsWith('EHLO'))).toHaveLength(2);
		expect(s.log).toContain('STARTTLS');
		expect(s.log).toContain('AUTH LOGIN');
		expect(decode(s.data())).toBe('secure');
	});

	it('trusts nothing that came before encryption started', async () => {
		// Whole replies, and the start of one that the encrypted part would finish.
		for (const early of ['250-fake\r\n250 AUTH PLAIN\r\n', '250-fake\r\n', '250 AUTH']) {
			const s = await fakeServer({ starttls: tlsFiles, auth: 'PLAIN', early });
			await expect(sendMail({ to: 'sam@x.test', subject: 'Hi', text: 'x' }, cfg(s.port, { security: 'starttls', user: 'u', password: 'p' })), early).rejects.toThrow('before encryption started');
			s.close();
			expect(s.log.filter((l) => l.startsWith('AUTH') || l.startsWith('MAIL'))).toEqual([]);
		}
	});

	it('sends no password to a server that offers no encryption', async () => {
		const s = await fakeServer({ auth: 'PLAIN' });
		await expect(sendMail({ to: 'sam@x.test', subject: 'Hi', text: 'x' }, cfg(s.port, { security: 'starttls', user: 'u', password: 'p' }))).rejects.toThrow('STARTTLS');
		s.close();
		expect(s.log.filter((l) => l.startsWith('AUTH'))).toEqual([]);
	});

	it('gives a password only to the server it was set with', () => {
		const names = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'];
		saved = { host: 'saved.test', user: 'saved-user', password: 'saved-pw' };
		Object.assign(process.env, { SMTP_USER: 'env-user', SMTP_PASSWORD: 'env-pw' });
		expect(mailConfig()).toMatchObject({ host: 'saved.test', user: 'saved-user', password: 'saved-pw' });
		saved = { host: 'saved.test' };
		expect(mailConfig()).toMatchObject({ user: '', password: '' });
		saved = { host: 'saved.test', user: 'saved-user', password: 'saved-pw' };
		process.env.SMTP_HOST = 'env.test';
		expect(mailConfig()).toMatchObject({ host: 'env.test', user: 'env-user', password: 'env-pw' });
		delete process.env.SMTP_USER;
		delete process.env.SMTP_PASSWORD;
		expect(mailConfig()).toMatchObject({ host: 'env.test', user: '', password: '' });
		for (const n of names) delete process.env[n];
		saved = undefined;
	});

	it('mails reset links only when the server knows its own address', () => {
		const was = { NODE_ENV: process.env.NODE_ENV, ORIGIN: process.env.ORIGIN };
		saved = { host: 'saved.test' };
		process.env.NODE_ENV = 'production';
		delete process.env.ORIGIN;
		expect(resetMailReady()).toBe(false);
		process.env.ORIGIN = 'https://cook.test';
		expect(resetMailReady()).toBe(true);
		saved = undefined;
		for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
	});

	it('reports a refused recipient', async () => {
		const server = net.createServer((sock) => {
			sock.write('220 hi\r\n');
			sock.on('data', (d) => sock.write(d.toString().startsWith('RCPT') ? '550 no such user\r\n' : '250 ok\r\n'));
		});
		await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
		await expect(sendMail({ to: 'x@y.test', subject: 's', text: 't' }, cfg((server.address() as net.AddressInfo).port))).rejects.toThrow(/recipient: 550/);
		server.close();
	});

	it('builds headers without injection', () => {
		const m = buildMessage(cfg(1), { to: 'a@b.test\r\nBcc: evil@x', subject: 'x\r\nBcc: evil@x', text: 'hi' });
		expect(m).not.toMatch(/\r\nBcc:/);
	});

	it('refuses an address that isn’t one before connecting', async () => {
		const cfg = { host: '127.0.0.1', port: 1, security: 'none', user: '', password: '', from: 'Box <box@x.test>' } as never;
		for (const to of ['a@x.test>\r\nRCPT TO:<b@x.test', 'a@x.test\nDATA', 'a@x.test b@x.test', '', `${'<'.repeat(100_000)}`])
			await expect(sendMail({ to, subject: 's', text: 't' }, cfg)).rejects.toThrow('isn’t an email address');
	});
});
