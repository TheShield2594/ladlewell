/** Shared by the service worker and the pages that read its caches (the offline page, Settings). */

export const CACHES = { pages: 'pages', images: 'images' } as const;

/** Served when a page you haven't opened before is asked for with no connection. */
export const OFFLINE_PAGE = '/offline';

/** SvelteKit's query parameter naming which parts of a page's data the client wants fresh, as 0s and 1s. */
export const INVALIDATED = 'x-sveltekit-invalidated';

export const isDataPath = (pathname: string) => pathname.endsWith('/__data.json');

/**
 * The address a page or its data is saved under. Cook mode's `step` only says which step to show first, which the
 * page reads from its own address, so one saved copy serves them all.
 */
export function savedAddress(url: URL): URL {
	const key = new URL(url);
	if (/^\/r\/[^/]+\/cook(\/__data\.json)?$/.test(key.pathname)) key.searchParams.delete('step');
	return key;
}

/**
 * Whether a saved data answer (`have`) can stand in for a request (`want`): the same page and query, and
 * every part the request asks for is in the answer. Extra parts are fine; the client just uses them.
 */
export function coversRequest(have: URL, want: URL): boolean {
	if (have.pathname !== want.pathname || !isDataPath(want.pathname)) return false;
	const h = have.searchParams.get(INVALIDATED) ?? '';
	const w = want.searchParams.get(INVALIDATED) ?? '';
	if (h.length !== w.length || [...w].some((bit, i) => bit === '1' && h[i] !== '1')) return false;
	const rest = (u: URL) => {
		const q = savedAddress(u).searchParams;
		q.delete(INVALIDATED);
		q.sort();
		return q.toString();
	};
	return rest(have) === rest(want);
}

/**
 * The page a saved request is for: `/r/soup/__data.json?…` and `/r/soup` are both `/r/soup`.
 * Used to tell which recipes can be opened offline.
 */
export function pagePath(url: URL): string {
	const p = isDataPath(url.pathname) ? url.pathname.slice(0, -'/__data.json'.length) || '/' : url.pathname;
	return p.length > 1 ? p.replace(/\/$/, '') : p;
}

/**
 * A saved data answer that holds every part of its page, so it serves that page however it's reached
 * (from the offline page, say, where the app's layout has to load too).
 */
export function isWholeData(url: URL): boolean {
	const bits = url.searchParams.get(INVALIDATED);
	return isDataPath(url.pathname) && !!bits && !bits.includes('0');
}

/**
 * Per key, only the most recently started job may finish its work: `start(key)` returns a check that
 * stays true until another job for the same key starts. Used so an older whole-data download can never
 * be written after a newer one was asked for.
 */
export function latestWins() {
	const seq = new Map<string, number>();
	return {
		start(key: string): () => boolean {
			const n = (seq.get(key) ?? 0) + 1;
			seq.set(key, n);
			return () => seq.get(key) === n;
		}
	};
}

/** Whole data for exactly this page with no other query, so it serves a plain link to it (`/r/soup`). */
export function servesPlainLink(url: URL): boolean {
	if (!isWholeData(url)) return false;
	const q = new URLSearchParams(url.search);
	q.delete(INVALIDATED);
	return q.size === 0;
}

/**
 * Writes `res` under `key` only if no clear happened since `gen` was read, and takes it back if a clear
 * happened while the write was finishing (a cache write commits only once the whole body has arrived,
 * which can be after the clear ran).
 */
export async function putIfCurrent(cache: Pick<Cache, 'put' | 'delete'>, key: RequestInfo, res: Response, gen: number, current: () => number): Promise<boolean> {
	if (gen !== current()) return false;
	await cache.put(key, res);
	if (gen === current()) return true;
	await cache.delete(key);
	return false;
}

/**
 * Every cache write goes through here so reads can wait out the ones a clear made stale. A stale write
 * takes itself back (see putIfCurrent), but between its write landing and its removal a read could see
 * it, so a read first waits for every write started before the latest clear to finish.
 */
export function cacheWrites(current: () => number) {
	const pending = new Set<{ gen: number; done: Promise<boolean> }>();
	return {
		put(cache: Pick<Cache, 'put' | 'delete'>, key: RequestInfo, res: Response, gen: number): Promise<boolean> {
			const entry = { gen, done: putIfCurrent(cache, key, res, gen, current) };
			pending.add(entry);
			const forget = () => void pending.delete(entry);
			entry.done.then(forget, forget);
			return entry.done;
		},
		/** Resolves once no write from before the latest clear is still in flight. */
		async settled(): Promise<void> {
			const g = current();
			const stale = [...pending].filter((w) => w.gen !== g).map((w) => w.done);
			if (stale.length) await Promise.allSettled(stale);
		}
	};
}

/**
 * The cache key for saved data: the address with its query sorted, so `?a=1&b=2` and `?b=2&a=1` (the same
 * page and parts) share one entry and a newer answer always replaces the older one.
 */
export function dataKey(url: URL): string {
	const key = savedAddress(url);
	key.searchParams.sort();
	return key.href;
}

/**
 * Saved data whose key isn't in `dataKey` form: written by an older worker, which kept the address as asked.
 * Such an entry would never be replaced by a newer save, so it's removed when this worker takes over.
 */
export function isLegacyDataKey(key: string): boolean {
	const url = new URL(key);
	return isDataPath(url.pathname) && dataKey(url) !== key;
}

/** The key of a data request's whole answer: the same page and query, every part asked for. */
export function wholeDataUrl(url: URL): URL {
	const whole = new URL(url);
	whole.searchParams.set(INVALIDATED, '1'.repeat((url.searchParams.get(INVALIDATED) ?? '').length));
	return new URL(dataKey(whole));
}

const isRedirectData = async (res: Response) => (await res.clone().text()).startsWith('{"type":"redirect"');

/**
 * Saves pages' data for offline use. Moving between pages inside the app asks only for the parts that
 * changed (`x-sveltekit-invalidated=001`), which can't be replayed from a different page later, so each
 * time partial data is saved the page's whole data is fetched and saved again too.
 *
 * The whole copy must never be older than the newest data saved for its page. So every way of writing it,
 * a request that asked for the whole data itself or the refresh after a partial save, takes a turn when
 * it starts, and only the newest turn may write; the old whole copy goes as soon as a refresh starts.
 */
export function dataSaver(deps: {
	fetch: (url: string) => Promise<Response>;
	keepable: (res: Response) => boolean;
	generation: () => number;
	put?: (cache: Pick<Cache, 'put' | 'delete'>, key: RequestInfo, res: Response, gen: number) => Promise<boolean>;
}) {
	const turns = latestWins();
	const put = deps.put ?? ((cache, key, res, gen) => putIfCurrent(cache, key, res, gen, deps.generation));

	async function refreshWhole(cache: Pick<Cache, 'put' | 'delete'>, url: URL, gen: number) {
		const whole = wholeDataUrl(url).href;
		const isLatest = turns.start(whole);
		await cache.delete(whole);
		try {
			const res = await deps.fetch(whole);
			if (!deps.keepable(res) || (await isRedirectData(res)) || !isLatest()) return;
			await put(cache, whole, res, gen);
		} catch {
			/* offline again: the partial copy still serves this page */
		}
	}

	return {
		/**
		 * Call as a data request starts, before its answer arrives; the returned function saves the answer.
		 * Starting is what orders the writes, so a slow answer can't overwrite one asked for after it.
		 */
		begin(url: URL) {
			const gen = deps.generation();
			const isLatest = isWholeData(url) ? turns.start(wholeDataUrl(url).href) : null;
			return async (cache: Pick<Cache, 'put' | 'delete'>, res: Response) => {
				// A signed-out data request answers 200 with a redirect inside; keep the good copy instead.
				if (await isRedirectData(res)) return;
				if (isLatest && !isLatest()) return;
				if (!(await put(cache, dataKey(url), res, gen))) return;
				if (!isLatest) await refreshWhole(cache, url, gen);
			};
		}
	};
}

/** Behind a sign-in proxy, each answer says whose it is. */
export const ACCOUNT_HEADER = 'x-ladlewell-account';

/**
 * Behind a sign-in proxy the person can change without a sign-in or sign-out here. `seen` is told whose each answer is
 * and clears the saved copies when that's someone new, before the answer is shown. `changes` says whether there is
 * such a proxy, so that a saved copy may be another person's until the server has answered.
 */
export function accountWatch(o: { read: () => Promise<string | null>; write: (account: string | null) => Promise<void>; clear: () => Promise<unknown> }) {
	let last: Promise<string | null> | null = null;
	const current = () => (last ??= o.read().catch(() => null));
	return {
		changes: async () => (await current()) !== null,
		/** `account` is the header: null when there's no such proxy. */
		seen(account: string | null): Promise<string | null> {
			const before = current();
			// One after another, so answers that arrive together clear once.
			return (last = before.then(async (was) => {
				if (was === account) return was;
				if (account !== null) await o.clear();
				await o.write(account).catch(() => {});
				return account;
			}));
		}
	};
}
