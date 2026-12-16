/** Shared by the service worker and the pages that read its caches (the offline page, Settings). */

export const CACHES = { pages: 'pages', images: 'images' } as const;

/** Served when a page you haven't opened before is asked for with no connection. */
export const OFFLINE_PAGE = '/offline';

/** SvelteKit's query parameter naming which parts of a page's data the client wants fresh, as 0s and 1s. */
export const INVALIDATED = 'x-sveltekit-invalidated';

export const isDataPath = (pathname: string) => pathname.endsWith('/__data.json');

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
		const q = new URLSearchParams(u.search);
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
