import { describe, expect, it } from 'vitest';
import { accountWatch, cacheWrites, coversRequest, dataKey, dataSaver, isLegacyDataKey, isWholeData, latestWins, pagePath, putIfCurrent, savedAddress, servesPlainLink } from './sw-cache';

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

describe('cook mode', () => {
	it('is saved once for every step', () => {
		const at = (path: string) => new URL(path, 'https://cook.example');
		expect(savedAddress(at('/r/soup/cook?step=2')).href).toBe('https://cook.example/r/soup/cook');
		expect(dataKey(at('/r/soup/cook/__data.json?step=2&x-sveltekit-invalidated=001'))).toBe(dataKey(at('/r/soup/cook/__data.json?x-sveltekit-invalidated=001')));
		expect(coversRequest(at('/r/soup/cook/__data.json?x-sveltekit-invalidated=111'), at('/r/soup/cook/__data.json?step=2&x-sveltekit-invalidated=001'))).toBe(true);
		expect(savedAddress(at('/plan?step=2')).search).toBe('?step=2');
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

describe('servesPlainLink', () => {
	it('only whole data with no other query serves a plain link', () => {
		expect(servesPlainLink(u('/r/soup/__data.json?x-sveltekit-invalidated=111'))).toBe(true);
		expect(servesPlainLink(u('/r/soup/__data.json?scale=2&x-sveltekit-invalidated=111'))).toBe(false);
		expect(servesPlainLink(u('/r/soup/__data.json?x-sveltekit-invalidated=011'))).toBe(false);
	});
});

describe('putIfCurrent', () => {
	function fakeCache(putDelay: number) {
		const store = new Map<string, Response>();
		return {
			store,
			put: async (k: RequestInfo, r: Response) => { await new Promise((ok) => setTimeout(ok, putDelay)); store.set(String(k), r); },
			delete: async (k: RequestInfo) => store.delete(String(k))
		};
	}
	it('writes when nothing was cleared', async () => {
		const c = fakeCache(1);
		const gen = 0;
		expect(await putIfCurrent(c, '/offline', new Response('a'), 0, () => gen)).toBe(true);
		expect(c.store.has('/offline')).toBe(true);
	});
	it('does not write a response fetched before a clear', async () => {
		const c = fakeCache(1);
		const gen = 1;
		expect(await putIfCurrent(c, '/offline', new Response('a'), 0, () => gen)).toBe(false);
		expect(c.store.has('/offline')).toBe(false);
	});
	it('takes the write back when a clear runs while its body is still arriving', async () => {
		const c = fakeCache(20);
		let gen = 0;
		const write = putIfCurrent(c, '/offline', new Response('previous person'), 0, () => gen);
		await new Promise((ok) => setTimeout(ok, 5));
		gen++; // sign-out clears while the write is in flight
		await c.delete('/offline');
		expect(await write).toBe(false);
		expect(c.store.has('/offline')).toBe(false);
	});
});

describe('cacheWrites', () => {
	const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
	// The write lands at 20ms; taking it back again takes until 40ms.
	function slowCache() {
		const store = new Map<string, string>();
		return {
			store,
			put: async (k: RequestInfo, r: Response) => { await wait(20); store.set(String(k), await r.text()); },
			delete: async (k: RequestInfo) => { await wait(20); return store.delete(String(k)); }
		};
	}
	it('a read during cleanup never sees the previous person\'s page', async () => {
		const c = slowCache();
		let gen = 0;
		const writes = cacheWrites(() => gen);
		const write = writes.put(c, '/offline', new Response('previous person'), 0);
		await wait(5);
		gen++; // sign-out clears while the write is in flight
		await wait(20); // the stale write has landed; its removal is still running
		expect(c.store.get('/offline')).toBe('previous person');
		await writes.settled(); // what every offline read does first
		expect(c.store.has('/offline')).toBe(false);
		expect(await write).toBe(false);
	});
	it('reads don\'t wait for writes made since the clear', async () => {
		const c = slowCache();
		const gen = 1;
		const writes = cacheWrites(() => gen);
		const write = writes.put(c, '/offline', new Response('current'), 1);
		let settled = false;
		await writes.settled().then(() => (settled = true));
		expect(settled).toBe(true);
		expect(c.store.has('/offline')).toBe(false);
		expect(await write).toBe(true);
	});
});

describe('isLegacyDataKey', () => {
	const base = 'https://cook.example/search/__data.json';
	it('flags data an older worker saved under an unsorted address', () => {
		expect(isLegacyDataKey(`${base}?x-sveltekit-invalidated=111&a=1`)).toBe(true);
		expect(isLegacyDataKey(`${base}?b=2&a=1&x-sveltekit-invalidated=111`)).toBe(true);
	});
	it('keeps sorted data keys and pages that are not data', () => {
		expect(isLegacyDataKey(`${base}?a=1&x-sveltekit-invalidated=111`)).toBe(false);
		expect(isLegacyDataKey(dataKey(new URL(`${base}?x-sveltekit-invalidated=111&b=2&a=1`)))).toBe(false);
		expect(isLegacyDataKey('https://cook.example/search?b=2&a=1')).toBe(false);
	});
});

describe('dataSaver', () => {
	const WHOLE = 'https://cook.example/r/soup/__data.json?x-sveltekit-invalidated=111';
	const PART = 'https://cook.example/r/soup/__data.json?x-sveltekit-invalidated=001';
	const later = <T>() => { let done!: (v: T) => void; const p = new Promise<T>((ok) => (done = ok)); return { p, done }; };
	function setup() {
		const store = new Map<string, string>();
		const cache = {
			put: async (k: RequestInfo, r: Response) => { store.set(String(k), await r.text()); },
			delete: async (k: RequestInfo) => store.delete(String(k))
		};
		let version = 'A';
		let gen = 0;
		const saver = dataSaver({ fetch: async () => new Response(`whole ${version}`), keepable: (r) => r.ok, generation: () => gen });
		return { store, cache, saver, setVersion: (v: string) => (version = v), clear: () => gen++ };
	}

	it('a partial save also saves the whole data', async () => {
		const { store, cache, saver } = setup();
		await saver.begin(new URL(PART))(cache, new Response('part A'));
		expect(store.get(PART)).toBe('part A');
		expect(store.get(WHOLE)).toBe('whole A');
	});

	it('a slow whole answer asked for before a newer partial save never overwrites it', async () => {
		const { store, cache, saver, setVersion } = setup();
		// 1. A request for the whole data starts and reads version A, but its answer is slow.
		const saveSlowWhole = saver.begin(new URL(WHOLE));
		const slow = later<Response>();
		// 2. The recipe changes; a partial request saves version B and refreshes the whole copy to B.
		setVersion('B');
		await saver.begin(new URL(PART))(cache, new Response('part B'));
		expect(store.get(WHOLE)).toBe('whole B');
		// 3. The slow answer (version A) arrives last.
		slow.done(new Response('whole A'));
		await saveSlowWhole(cache, await slow.p);
		expect(store.get(WHOLE)).toBe('whole B');
	});

	it('a whole answer asked for after the partial save is kept', async () => {
		const { store, cache, saver, setVersion } = setup();
		await saver.begin(new URL(PART))(cache, new Response('part A'));
		setVersion('C');
		await saver.begin(new URL(WHOLE))(cache, new Response('whole C'));
		expect(store.get(WHOLE)).toBe('whole C');
	});

	it('nothing asked for before a clear is saved after it', async () => {
		const { store, cache, saver, clear } = setup();
		const save = saver.begin(new URL(PART));
		clear();
		await save(cache, new Response('part of the last person'));
		expect(store.size).toBe(0);
	});

	it('the same page asked for with its query in another order shares one saved copy', async () => {
		const { store, cache, saver, setVersion } = setup();
		const base = 'https://cook.example/search/__data.json';
		await saver.begin(new URL(`${base}?a=1&b=2&x-sveltekit-invalidated=111`))(cache, new Response('whole A'));
		setVersion('B');
		await saver.begin(new URL(`${base}?b=2&x-sveltekit-invalidated=001&a=1`))(cache, new Response('part B'));
		const wholeKey = dataKey(new URL(`${base}?x-sveltekit-invalidated=111&b=2&a=1`));
		expect(wholeKey).toBe(dataKey(new URL(`${base}?a=1&b=2&x-sveltekit-invalidated=111`)));
		expect(store.get(wholeKey)).toBe('whole B');
		expect([...store.keys()].filter((k) => k.endsWith('=111'))).toEqual([wholeKey]);
	});

	it('a redirect answer (signed out) keeps the saved copy', async () => {
		const { store, cache, saver } = setup();
		await saver.begin(new URL(WHOLE))(cache, new Response('whole A'));
		await saver.begin(new URL(WHOLE))(cache, new Response('{"type":"redirect","location":"/login"}'));
		expect(store.get(WHOLE)).toBe('whole A');
	});
});

describe('accountWatch', () => {
	const watch = (kept: string | null = null) => {
		const log: string[] = [];
		const store = { kept };
		return { store, log, w: accountWatch({ read: async () => store.kept, write: async (a) => void (store.kept = a, log.push(`keep ${a}`)), clear: async () => void log.push('clear') }) };
	};
	it('clears the saved copies before an answer for someone else is shown', async () => {
		const { store, log, w } = watch('ann');
		expect(await w.changes()).toBe(true);
		await w.seen('ann');
		expect(log).toEqual([]);
		await Promise.all([w.seen('bea'), w.seen('bea')]);
		expect(log).toEqual(['clear', 'keep bea']);
		expect(store.kept).toBe('bea');
	});
	it('does nothing without a sign-in proxy, or once it’s gone', async () => {
		const none = watch();
		await none.w.seen(null);
		expect([await none.w.changes(), none.log]).toEqual([false, []]);
		const gone = watch('ann');
		await gone.w.seen(null);
		expect([await gone.w.changes(), gone.log]).toEqual([false, ['keep null']]);
	});
	it('works on when the browser keeps nothing', async () => {
		const w = accountWatch({ read: async () => { throw new Error('no'); }, write: async () => { throw new Error('no'); }, clear: async () => {} });
		expect(await w.changes()).toBe(false);
		await w.seen('ann');
		expect(await w.changes()).toBe(true);
	});
});
