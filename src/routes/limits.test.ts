import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'ladlewell.db');
process.env.LADLEWELL_NO_SCHEDULER = '1';
const sent: string[] = [];
vi.mock('$lib/server/mail', async (real) => ({ ...(await real<object>()), trySend: async (m: { to: string; subject: string }) => (sent.push(m.subject), null) }));
const { run } = await import('$lib/server/db');
const auth = await import('$lib/server/auth');
const { saveRecipe } = await import('$lib/server/recipes');
const { createList } = await import('$lib/server/shopping');
const { handle } = await import('../hooks.server');

const session = (id: string) => auth.startSession(id, { set: () => {} } as never, false);
const ann = auth.createUser('ann@x.test', 'Ann', 'password1', true);
const bo = auth.createUser('bo@x.test', 'Bo', 'password1');
const soup = saveRecipe({ name: 'Soup', ingredients: [{ food: 'leek' }], steps: [] }, { userId: ann });
const as = (id: string) => ({ user: auth.userFromSession(session(id))!, locale: 'en' });
const post = (id: string, fields: Record<string, string>) => {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return { request: new Request('http://x.test/', { method: 'POST', body }), url: new URL('http://x.test/'), locals: as(id) } as never;
};
/** The status an endpoint answers with, given back or thrown. */
const status = async (p: Promise<unknown>) => p.then((r) => (r as { status: number }).status, (e) => (e as { status: number }).status);

describe('imports', () => {
	const running = (id: string, n: number) => {
		run('DELETE FROM imports');
		for (let i = 0; i < n; i++) run("INSERT INTO imports (id, source, status, created_by) VALUES (?, 'url', 'running', ?)", `${i}`, id);
	};
	afterEach(() => run('DELETE FROM imports'));

	it('take only so many links at once', async () => {
		const { actions } = await import('./(app)/r/new/+page.server');
		const links = (n: number) => Array.from({ length: n }, (_, i) => `http://127.0.0.1:9/${i}`).join('\n');
		expect(await actions.bulk(post(bo, { urls: links(501) }))).toMatchObject({ status: 400, data: { error: expect.stringContaining('500') } });
		// The same link twice is one link.
		expect(await status(actions.bulk(post(bo, { urls: `${links(1)}\n`.repeat(501) })) as Promise<unknown>)).toBe(303);
	});

	it('wait for someone’s others to finish', async () => {
		const { actions: page } = await import('./(app)/r/new/+page.server');
		const { actions } = await import('./(app)/import/+page.server');
		const all = async (id: string) => [
			await status(actions.file(post(id, {})) as Promise<unknown>), await status(actions.mealie(post(id, { url: 'http://127.0.0.1:9', token: 't' })) as Promise<unknown>),
			await status(page.bulk(post(id, { urls: 'http://127.0.0.1:9/' })) as Promise<unknown>) // last: it starts one
		];
		running(bo, 2);
		expect(await all(bo)).toEqual([429, 429, 429]);
		expect(await all(ann)).toEqual([400, 400, 303]);
		running(bo, 1);
		expect(await all(bo)).toEqual([400, 400, 303]);
	});

	it('tell members nothing of what’s at an address', async () => {
		const { actions } = await import('./(app)/import/+page.server');
		const ask = async (id: string) => ((await actions.mealie(post(id, { url: 'http://127.0.0.1:9', token: 't' }))) as unknown as { data: { mealieError: string } }).data.mealieError;
		expect(await ask(bo)).toBe('Couldn’t connect to Mealie with that address and token.');
		expect(await ask(ann)).toContain('ECONNREFUSED');
	});

	it('from a Mealie on the home network are for admins', async () => {
		const { mealieApi } = await import('$lib/server/importers');
		const { actions } = await import('./(app)/import/+page.server');
		await expect(mealieApi({ baseUrl: 'http://192.168.1.20', token: 't', publicOnly: true })).rejects.toThrow('won’t send requests');
		const outbound = await import('$lib/server/outbound');
		const asked: unknown[] = [];
		const spy = vi.spyOn(outbound, 'download').mockImplementation(async (_, o) => { asked.push([o?.loopback, o?.publicOnly]); throw new Error('no'); });
		for (const id of [bo, ann]) await actions.mealie(post(id, { url: 'http://mealie.home', token: 't' }));
		expect([asked[0], asked.at(-1)]).toEqual([[false, true], [true, false]]);
		spy.mockRestore();
	});
});

describe('downloads', () => {
	it('of the export are one at a time for each person, until it has been sent', async () => {
		const { GET } = await import('./api/export/+server');
		const ask = (id: string) => GET({ locals: as(id), url: new URL('http://x.test/api/export') } as never) as Promise<Response>;
		const first = await ask(ann);
		expect(await status(ask(ann))).toBe(429);
		const other = await ask(bo);
		expect(other.status).toBe(200);
		await Promise.all([first.arrayBuffer(), other.arrayBuffer()]);
		await vi.waitFor(async () => {
			const again = await ask(ann);
			await again.arrayBuffer();
			expect(again.status).toBe(200);
		});
		// One nobody waits for gives its place back too.
		await vi.waitFor(async () => (await ask(bo)).body!.cancel());
		await vi.waitFor(async () => expect((await ask(bo)).status).toBe(200));
	});

	it('of a cookbook’s PDF are one at a time for each person', async () => {
		const { saveCookbook } = await import('$lib/server/cookbooks');
		const slug = saveCookbook({ name: 'All', description: '', filter: {} });
		const { GET } = await import('./(app)/cookbooks/[slug]/pdf/+server');
		const ask = () => status(GET({ locals: as(ann), params: { slug }, url: new URL('http://x.test/') } as never) as Promise<unknown>);
		expect((await Promise.all([ask(), ask()])).sort()).toEqual([200, 429]);
		expect(await ask()).toBe(200);
	});
});

it('invites are mailed only so often, and still made after that', async () => {
	const { actions } = await import('./(app)/settings/household/+page.server');
	run('UPDATE users SET name = ? WHERE id = ?', 'Win a prize now '.repeat(20), bo);
	auth.setPermissions(bo, { invite: true });
	const invite = (id: string) => actions.invite(post(id, { to: 'x@y.test' })) as Promise<{ inviteToken: string; mailError?: string }>;
	for (let i = 0; i < 20; i++) expect((await invite(bo)).mailError).toBeUndefined();
	const more = await invite(bo);
	expect(more).toMatchObject({ inviteToken: expect.any(String), mailError: expect.stringContaining('Too many') });
	expect(sent).toHaveLength(20);
	expect(sent[0].length).toBeLessThan(120);
	expect((await invite(ann)).mailError).toBeUndefined();
});

it('a list takes only so many recipes as made already', async () => {
	const { POST } = await import('./api/lists/[id]/recipes/+server');
	const list = createList('home', 'L');
	const add = (readyMade: string[]) => status(POST({ params: { id: list }, locals: as(ann), request: new Request('http://x.test/', { method: 'POST', body: JSON.stringify({ recipe: soup.slug, readyMade }) }) } as never) as Promise<unknown>);
	expect([await add(Array(501).fill('soup')), await add(Array(500).fill('soup'))]).toEqual([400, 200]);
});

describe('the request hook', () => {
	const ask = async (cookie: string, path: string, route: string, init: RequestInit) => {
		const url = new URL(path, 'http://x.test');
		const event = { url, request: new Request(url, init), route: { id: route }, isDataRequest: false, params: {}, locals: {}, cookies: { get: () => cookie, set: () => {}, delete: () => {} }, getClientAddress: () => '127.0.0.1' };
		return handle({ event, resolve: async () => new Response('ran') } as never);
	};

	it('takes more for an import than elsewhere, and more again for a backup', async () => {
		const GB = 1024 ** 3;
		const size = async (path: string, route: string, n: number) => (await ask(session(ann), path, route, { method: 'POST', body: 'x', headers: { 'content-length': `${n}` } })).status;
		expect([await size('/r/new', '/(app)/r/new', GB), await size('/import', '/(app)/import', GB), await size('/import', '/(app)/import', 5 * GB), await size('/settings/backups', '/(app)/settings/backups', 5 * GB), await size('/settings/backups', '/(app)/settings/backups', 30 * GB)])
			.toEqual([413, 200, 413, 200, 413]);
	});

	it('remembers through sign-in that a link to import came from another site', async () => {
		const next = async (path: string, from: string) => {
			const e = await ask('', path, '/(app)/r/new', { headers: { 'sec-fetch-site': from } }).then(() => null, (e) => e as { location: string });
			return new URL(e!.location, 'http://x.test').searchParams.get('next');
		};
		expect(await next('/r/new?url=http://a.test/', 'cross-site')).toBe('/r/new?url=http://a.test/&wait=1');
		expect(await next('/r/new?url=http://a.test/', 'none')).toBe('/r/new?url=http://a.test/');
		expect(await next('/r/new', 'cross-site')).toBe('/r/new?wait=1');
	});
});
