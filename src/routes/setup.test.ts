import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
process.env.LADLEWELL_NO_SCHEDULER = '1';
const log: string[] = [];
vi.stubGlobal('console', { ...console, log: (l: unknown) => void log.push(String(l)) });
const { get, run } = await import('$lib/server/db');
await import('../hooks.server');
const { load, actions } = await import('./(auth)/setup/+page.server');

/** The codes in the log so far. */
const codes = () => log.flatMap((l) => /Setup code for the first one: (\S+)/.exec(l)?.[1] ?? []);
const cookies = { get: () => undefined, set: () => {}, delete: () => {} };
const setUp = async (code: string | null, email = 'a@x.test') => {
	const body = new FormData();
	for (const [k, v] of Object.entries({ name: 'A', email, password: 'password1', ...(code !== null && { code }) })) body.set(k, v);
	const e = { request: new Request('http://x.test/setup', { method: 'POST', body }), cookies, url: new URL('http://x.test/setup'), locals: { locale: 'en' } };
	return (actions.default(e as never) as Promise<{ status: number; data: { error: string } }>).catch((r) => r as { status: number; location: string });
};
const people = () => get<{ n: number }>('SELECT count(*) AS n FROM users')!.n;

describe('the first account', () => {
	it('takes the code from the server’s log', async () => {
		// Written when the server starts, and not again for each visitor.
		expect(codes()).toEqual([expect.stringMatching(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)]);
		load();
		load();
		expect(codes()).toHaveLength(1);
		const [code] = codes();
		for (const wrong of [null, '', ' ', '-', 'AAAA-AAAA-AAAA', code.slice(0, -1), `${code}A`, 'x'.repeat(100_000)])
			expect(await setUp(wrong), String(wrong).slice(0, 20)).toMatchObject({ status: 400, data: { error: expect.stringContaining('setup code') } });
		expect(people()).toBe(0);
		// Typed as people do, and by two at once: only one of them gets it.
		const answers = await Promise.all([setUp(` ${code.toLowerCase().replaceAll('-', ' ')} `), setUp(code, 'b@x.test')]);
		expect(answers.map((a) => (a as { location: string }).location).sort()).toEqual(['/import?welcome=1', '/login']);
		expect([people(), get<{ a: number }>('SELECT is_admin AS a FROM users')!.a]).toEqual([1, 1]);
	});

	it('takes a new code when everyone is gone again', async () => {
		run('DELETE FROM users');
		expect(await setUp(codes()[0])).toMatchObject({ status: 400 });
		load();
		expect(codes()).toHaveLength(2);
		expect(codes()[1]).not.toBe(codes()[0]);
		expect(await setUp(codes()[1])).toMatchObject({ location: '/import?welcome=1' });
	});
});
