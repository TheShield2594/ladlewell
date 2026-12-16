import { describe, expect, it } from 'vitest';
import { coversRequest, isWholeData, latestWins, pagePath } from './sw-cache';

const u = (s: string) => new URL(s, 'https://cook.example');

describe('coversRequest', () => {
	it('a whole answer stands in for a partial request', () => {
		expect(coversRequest(u('/r/soup/__data.json?x-sveltekit-invalidated=111'), u('/r/soup/__data.json?x-sveltekit-invalidated=011'))).toBe(true);
		expect(coversRequest(u('/r/soup/__data.json?x-sveltekit-invalidated=111'), u('/r/soup/__data.json?x-sveltekit-invalidated=001'))).toBe(true);
	});
	it('a partial answer does not stand in for a request that needs more', () => {
		expect(coversRequest(u('/r/soup/__data.json?x-sveltekit-invalidated=001'), u('/r/soup/__data.json?x-sveltekit-invalidated=011'))).toBe(false);
	});
	it('different pages, layouts or queries never match', () => {
		expect(coversRequest(u('/r/stew/__data.json?x-sveltekit-invalidated=111'), u('/r/soup/__data.json?x-sveltekit-invalidated=011'))).toBe(false);
		expect(coversRequest(u('/r/soup/__data.json?x-sveltekit-invalidated=11'), u('/r/soup/__data.json?x-sveltekit-invalidated=011'))).toBe(false);
		expect(coversRequest(u('/__data.json?q=a&x-sveltekit-invalidated=111'), u('/__data.json?q=b&x-sveltekit-invalidated=011'))).toBe(false);
		expect(coversRequest(u('/r/soup?x-sveltekit-invalidated=111'), u('/r/soup?x-sveltekit-invalidated=011'))).toBe(false);
	});
	it('query order does not matter', () => {
		expect(coversRequest(u('/__data.json?a=1&b=2&x-sveltekit-invalidated=111'), u('/__data.json?x-sveltekit-invalidated=011&b=2&a=1'))).toBe(true);
	});
});

describe('pagePath', () => {
	it('maps data requests and pages to the same path', () => {
		expect(pagePath(u('/r/soup/__data.json?x-sveltekit-invalidated=01'))).toBe('/r/soup');
		expect(pagePath(u('/r/soup'))).toBe('/r/soup');
		expect(pagePath(u('/__data.json'))).toBe('/');
		expect(pagePath(u('/'))).toBe('/');
	});
});

describe('isWholeData', () => {
	it('only a data answer with every part counts', () => {
		expect(isWholeData(u('/r/soup/__data.json?x-sveltekit-invalidated=111'))).toBe(true);
		expect(isWholeData(u('/r/soup/__data.json?x-sveltekit-invalidated=001'))).toBe(false);
		expect(isWholeData(u('/r/soup/__data.json'))).toBe(false);
		expect(isWholeData(u('/r/soup'))).toBe(false);
	});
});

describe('latestWins', () => {
	it('an older job loses once a newer one for the same key starts, even if it finishes last', async () => {
		const jobs = latestWins();
		const saved: string[] = [];
		const run = async (version: string, delay: number) => {
			const isLatest = jobs.start('/r/soup');
			await new Promise((r) => setTimeout(r, delay));
			if (isLatest()) saved.push(version);
		};
		// Version A's download is slow; a newer partial save starts B, which finishes first.
		await Promise.all([run('A', 20), run('B', 5)]);
		expect(saved).toEqual(['B']);
	});
	it('jobs for different keys do not affect each other', () => {
		const jobs = latestWins();
		const a = jobs.start('/r/a');
		const b = jobs.start('/r/b');
		expect(a()).toBe(true);
		expect(b()).toBe(true);
	});
});
