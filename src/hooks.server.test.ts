import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
process.env.LADLEWELL_NO_SCHEDULER = '1';
const { handle } = await import('./hooks.server');
const auth = await import('$lib/server/auth');

const session = (userId: string) => {
	let id = '';
	auth.startSession(userId, { set: (_: string, v: string) => (id = v) } as never, false);
	return id;
};
const admin = session(auth.createUser('a@x.test', 'Admin', 'password1', true));
const member = session(auth.createUser('m@x.test', 'Member', 'password1'));

/** A request as SvelteKit hands it to the hook: the address as typed, and the route it matched. */
async function ask(as: string, path: string, routeId: string, opts: { method?: string; data?: boolean } = {}) {
	const url = new URL(path, 'http://localhost');
	const resolve = vi.fn(async () => new Response('ran'));
	const event = {
		url, request: new Request(url, { method: opts.method ?? 'GET' }), route: { id: routeId }, isDataRequest: !!opts.data, params: {}, locals: {},
		cookies: { get: () => as, set: () => {}, delete: () => {} }, getClientAddress: () => '127.0.0.1'
	};
	const res = await handle({ event, resolve } as never);
	return { status: res.status, ran: resolve.mock.calls.length > 0 };
}

const PAGES = ['site', 'ai', 'backups', 'webhooks', 'maintenance'];

describe('admin settings', () => {
	it.each(PAGES)('/settings/%s refuses changes from members, however the address is written', async (p) => {
		for (const path of [`/settings/${p}`, `/%73ettings/${p}`, `/settings/%${p.charCodeAt(0).toString(16)}${p.slice(1)}`])
			expect(await ask(member, path, `/(app)/settings/${p}`, { method: 'POST' }), path).toEqual({ status: 403, ran: false });
		expect(await ask(admin, `/settings/${p}`, `/(app)/settings/${p}`, { method: 'POST' })).toEqual({ status: 200, ran: true });
	});

	it.each(PAGES)('/settings/%s keeps its data from members when the layout is skipped', async (p) => {
		expect(await ask(member, `/settings/${p}?x-sveltekit-invalidated=0001`, `/(app)/settings/${p}`, { data: true })).toEqual({ status: 403, ran: false });
		expect(await ask(admin, `/settings/${p}`, `/(app)/settings/${p}`, { data: true })).toEqual({ status: 200, ran: true });
	});

	it('leaves members their own settings', async () => {
		expect(await ask(member, '/settings', '/(app)/settings', { method: 'POST' })).toEqual({ status: 200, ran: true });
	});

	const loads = import.meta.glob('./routes/**/settings/*/+page.server.ts');
	it('checks in every page’s own load too', async () => {
		const pages = Object.entries(loads).filter(([file]) => !file.includes('/household/')); // open to people who manage theirs
		expect(pages.length).toBeGreaterThanOrEqual(PAGES.length);
		for (const [file, open] of pages) {
			const { load } = (await open()) as { load: (e: unknown) => unknown };
			await expect((async () => load({ locals: { user: { isAdmin: false }, locale: 'en' } }))(), file).rejects.toMatchObject({ status: 403 });
		}
	});
});

describe('scraper debug', () => {
	it('doesn’t open addresses on this machine or cloud metadata', async () => {
		const { load } = await import('./routes/(app)/r/new/debug/+page.server');
		for (const url of ['http://127.0.0.1:9/', 'http://localhost:9/', 'http://169.254.169.254/latest/meta-data/'])
			expect(await load({ url: new URL(`http://x.test/?url=${encodeURIComponent(url)}`), locals: { locale: 'en' } } as never), url)
				.toMatchObject({ result: null, error: expect.stringContaining('won’t send requests') });
	});
});
