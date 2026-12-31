import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';
import { getSetting } from './settings';

/** Outgoing mail settings. Environment variables win over what's saved in Site settings. */
export interface MailConfig {
	host: string;
	port: number;
	/** "tls" = implicit TLS (465), "starttls" = upgrade after EHLO (587), "none" = plain (local relays only). */
	security: 'tls' | 'starttls' | 'none';
	user: string;
	password: string;
	from: string;
}

export function mailConfig(): MailConfig | null {
	const saved = getSetting<Partial<MailConfig>>('smtp', {});
	const env = process.env;
	const host = env.SMTP_HOST || saved.host || '';
	if (!host) return null;
	const security = (env.SMTP_SECURITY || saved.security || 'starttls') as MailConfig['security'];
	const port = Number(env.SMTP_PORT || saved.port || (security === 'tls' ? 465 : security === 'none' ? 25 : 587));
	return {
		host,
		port,
		security: ['tls', 'starttls', 'none'].includes(security) ? security : 'starttls',
		// A sign-in goes only to the host it was set with: the environment's to the environment's, a saved one to the saved.
		user: env.SMTP_HOST ? (env.SMTP_USER ?? '') : (saved.user ?? ''),
		password: env.SMTP_HOST ? (env.SMTP_PASSWORD ?? '') : (saved.password ?? ''),
		from: env.SMTP_FROM || saved.from || `Ladlewell <ladlewell@${host}>`
	};
}

export const mailFromEnv = () => !!process.env.SMTP_HOST;
export const mailReady = () => mailConfig() !== null;
/**
 * Whether reset links can be mailed to people who aren't signed in. The link has to start with this server's address,
 * and without ORIGIN that would be whatever address the request, which anyone can send, says.
 */
export const resetMailReady = () => mailReady() && (!!process.env.ORIGIN || process.env.NODE_ENV !== 'production');

export interface Message {
	to: string;
	subject: string;
	text: string;
}

const address = (s: string) => /<([^<>]+)>/.exec(s)?.[1] ?? s.trim();
/** The address for a mail command, which a line break or bracket inside it could turn into several commands. */
function envelope(s: string): string {
	const a = address(s);
	// eslint-disable-next-line no-control-regex
	if (!a || a.length > 320 || /[\s<>\u0000-\u001f\u007f]/.test(a)) throw new Error('That isn’t an email address.');
	return a;
}
const clean = (s: string) => s.replace(/[\r\n]+/g, ' ');
/** RFC 2047 encode a header value when it isn't plain ASCII. */
const header = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? clean(s) : `=?UTF-8?B?${Buffer.from(clean(s)).toString('base64')}?=`);

export function buildMessage(cfg: MailConfig, m: Message) {
	const from = cfg.from;
	const fromName = /^(.*?)\s*</.exec(from)?.[1]?.replace(/^"|"$/g, '');
	const body = m.text.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
	return [
		`From: ${fromName ? `${header(fromName)} <${address(from)}>` : address(from)}`,
		`To: ${clean(m.to)}`,
		`Subject: ${header(m.subject)}`,
		`Date: ${new Date().toUTCString()}`,
		`Message-ID: <${crypto.randomUUID()}@${address(from).split('@')[1] ?? 'ladlewell'}>`,
		'MIME-Version: 1.0',
		'Content-Type: text/plain; charset=utf-8',
		'Content-Transfer-Encoding: base64',
		'',
		Buffer.from(body).toString('base64').replace(/.{76}/g, '$&\r\n'),
		''
	].join('\r\n');
}

/** A small SMTP conversation: EHLO, optional STARTTLS, AUTH PLAIN/LOGIN, one message. */
export async function sendMail(m: Message, cfg = mailConfig()): Promise<void> {
	if (!cfg) throw new Error('Email isn’t set up.');
	const [from, to] = [envelope(cfg.from), envelope(m.to)];
	let socket: net.Socket = cfg.security === 'tls' ? tls.connect({ host: cfg.host, port: cfg.port, servername: net.isIP(cfg.host) ? undefined : cfg.host }) : net.connect({ host: cfg.host, port: cfg.port });
	socket.setTimeout(20_000);

	let buffer = '';
	let waiting: ((line: { code: number; text: string }) => void) | null = null;
	let failure: Error | null = null;
	const replies: { code: number; text: string }[] = [];
	let lines: string[] = [];

	const attach = (s: net.Socket) => {
		s.setEncoding('utf8');
		s.on('data', (chunk: string) => {
			buffer += chunk;
			let i;
			while ((i = buffer.indexOf('\n')) >= 0) {
				const line = buffer.slice(0, i).replace(/\r$/, '');
				buffer = buffer.slice(i + 1);
				lines.push(line.slice(4));
				if (line[3] !== '-') {
					const reply = { code: Number(line.slice(0, 3)), text: lines.join('\n') };
					lines = [];
					if (waiting) {
						const w = waiting;
						waiting = null;
						w(reply);
					} else replies.push(reply);
				}
			}
		});
		s.on('error', (e) => (failure = e));
		s.on('timeout', () => {
			failure = new Error('The mail server stopped answering.');
			s.destroy();
		});
	};
	attach(socket);

	const read = () =>
		new Promise<{ code: number; text: string }>((resolve, reject) => {
			if (replies.length) return resolve(replies.shift()!);
			if (failure) return reject(failure);
			waiting = resolve;
			const fail = (e?: Error) => {
				if (waiting === resolve) {
					waiting = null;
					reject(e ?? failure ?? new Error('The mail server closed the connection.'));
				}
			};
			socket.once('error', fail);
			socket.once('close', () => fail());
		});
	const expect = async (ok: number[], what: string) => {
		const r = await read();
		if (!ok.includes(r.code)) throw new Error(`Mail server refused ${what}: ${r.code} ${r.text.split('\n').pop()}`);
		return r;
	};
	const send = (line: string) => socket.write(line + '\r\n');
	const ask = (line: string, ok: number[], what = line.split(' ')[0]) => (send(line), expect(ok, what));

	try {
		if (cfg.security === 'tls') await new Promise<void>((res, rej) => (socket as tls.TLSSocket).once('secureConnect', res).once('error', rej));
		await expect([220], 'the connection');
		const name = os.hostname() || 'ladlewell';
		let ehlo = await ask(`EHLO ${name}`, [250]);
		if (cfg.security === 'starttls') {
			if (!/^STARTTLS/im.test(ehlo.text)) throw new Error('The mail server doesn’t offer STARTTLS. Pick another security setting.');
			await ask('STARTTLS', [220]);
			// Anything already here came unencrypted, from who knows whom.
			if (buffer || lines.length || replies.length) throw new Error('The mail server sent more than it should before encryption started.');
			socket.removeAllListeners('data');
			socket = await new Promise<tls.TLSSocket>((res, rej) => {
				const t = tls.connect({ socket, servername: net.isIP(cfg.host) ? undefined : cfg.host }, () => res(t));
				t.once('error', rej);
			});
			socket.setTimeout(20_000);
			attach(socket);
			ehlo = await ask(`EHLO ${name}`, [250]);
		}
		if (cfg.user) {
			const auth = /^AUTH\s+(.*)$/im.exec(ehlo.text)?.[1]?.toUpperCase() ?? 'PLAIN LOGIN';
			if (auth.includes('PLAIN')) {
				await ask(`AUTH PLAIN ${Buffer.from(`\0${cfg.user}\0${cfg.password}`).toString('base64')}`, [235], 'the login');
			} else {
				await ask('AUTH LOGIN', [334], 'the login');
				await ask(Buffer.from(cfg.user).toString('base64'), [334], 'the user name');
				await ask(Buffer.from(cfg.password).toString('base64'), [235], 'the password');
			}
		}
		await ask(`MAIL FROM:<${from}>`, [250], 'the sender');
		await ask(`RCPT TO:<${to}>`, [250, 251], 'the recipient');
		await ask('DATA', [354]);
		socket.write(buildMessage(cfg, m) + '.\r\n');
		await expect([250], 'the message');
		send('QUIT');
	} finally {
		setTimeout(() => socket.destroy(), 200).unref?.();
	}
}

/** Send, but never throw: callers fall back to showing a link. */
export async function trySend(m: Message): Promise<string | null> {
	if (!mailReady()) return 'Email isn’t set up.';
	try {
		await sendMail(m);
		return null;
	} catch (e) {
		console.error('mail:', (e as Error).message);
		return (e as Error).message;
	}
}
