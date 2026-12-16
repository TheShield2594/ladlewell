/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { build, files, version } from '$service-worker';
import { coversRequest, INVALIDATED, isDataPath, OFFLINE_PAGE, CACHES } from '$lib/sw-cache';

const sw = self as unknown as ServiceWorkerGlobalScope;
const SHELL = `shell-${version}`;
const { pages: PAGES, images: IMAGES } = CACHES;
/** Oldest entries go first once a cache holds more than this. */
const LIMITS: Record<string, number> = { [PAGES]: 300, [IMAGES]: 500 };
/**
 * Bumped when the offline copies are cleared (sign-out, sign-in, Settings). A response fetched before the
 * clear is never written after it, so an answer meant for the last person can't come back.
 */
let generation = 0;
/** On a weak signal, how long a page waits for the server before the saved copy is shown instead. */
const SLOW_MS = 4000;

// The front page's photos aren't part of the app, and every browser that installs apps reads WOFF2, so
// neither is downloaded on install. Fonts ship both WOFF and WOFF2; precaching both doubled the font bytes.
const PRECACHE = [...build.filter((f) => !f.endsWith('.woff')), ...files.filter((f) => !f.startsWith('/welcome/'))];
const PRECACHED = new Set(PRECACHE);

sw.addEventListener('install', (e) => {
	e.waitUntil(
		(async () => {
			const c = await caches.open(SHELL);
			await c.addAll(PRECACHE);
			// The offline page is rendered by the server, so it is in the reader's language and layout.
			await saveOfflinePage(c);
			await sw.skipWaiting();
		})()
	);
});

sw.addEventListener('activate', (e) => {
	e.waitUntil(
		(async () => {
			// Starts the page request while the worker boots, instead of after.
			await sw.registration.navigationPreload?.enable().catch(() => {});
			const keep = new Set([SHELL, PAGES, IMAGES]);
			await Promise.all((await caches.keys()).filter((k) => !keep.has(k)).map((k) => caches.delete(k)));
			await sw.clients.claim();
		})()
	);
});

/**
 * Offline kitchen: the app shell is precached; pages and their data are network-first with the last copy as
 * a fallback (shown early when the signal is too weak to answer), so a recipe you've opened before still opens
 * in the shop or with no signal; photos are cache-first. The shopping list keeps its own offline queue
 * (localStorage), so API calls are never cached here.
 */
sw.addEventListener('fetch', (e) => {
	const req = e.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== sw.location.origin) return;
	const p = url.pathname;
	// The shell first: its CSS and fonts live under /_app/immutable/assets/, which the attachment rule below would skip.
	if (PRECACHED.has(p)) {
		e.respondWith(caches.match(req, { cacheName: SHELL }).then((hit) => hit ?? fetch(req)));
		return;
	}
	// Recipe attachments (/r/…/assets/…), downloads and API calls always go to the server.
	if (p.startsWith('/api/') || p.startsWith('/logout') || p.startsWith('/settings/backups/') || p.includes('/assets/') || p.startsWith('/ical/') || p.endsWith('/pdf')) return;
	if (p.startsWith('/images/')) {
		e.respondWith(cacheFirst(e, req));
		return;
	}
	e.respondWith(networkFirst(e, req, url));
});

async function cacheFirst(e: FetchEvent, req: Request) {
	const c = await caches.open(IMAGES);
	const hit = await c.match(req);
	if (hit) return hit;
	const gen = generation;
	const res = await fetch(req);
	if (res.ok && res.type === 'basic') {
		const copy = res.clone();
		e.waitUntil((async () => { if (gen === generation) await c.put(req, copy); await trim(IMAGES); })());
	}
	return res;
}

async function networkFirst(e: FetchEvent, req: Request, url: URL): Promise<Response> {
	const cache = await caches.open(PAGES);
	const data = isDataPath(url.pathname);
	const gen = generation;
	const network = (async () => {
		const preloaded = req.mode === 'navigate' ? ((await e.preloadResponse) as Response | undefined) : undefined;
		const res = preloaded ?? (await fetch(req));
		if (keepable(res, data)) e.waitUntil(save(cache, req, url, res.clone(), data, gen));
		if (req.mode === 'navigate' && res.ok) e.waitUntil(refreshOfflinePage());
		return res;
	})();
	const saved = () => (data ? savedData(cache, url) : cache.match(req));
	// A slow answer with a saved copy at hand shows the copy; the answer still updates it for next time.
	const slow = new Promise<Response | undefined>((ok) => setTimeout(async () => ok(await saved()), SLOW_MS));
	e.waitUntil(network.then(() => {}, () => {}));
	try {
		return (await Promise.race([network, slow.then((hit) => hit ?? network)])) as Response;
	} catch {
		const hit = await saved();
		if (hit) return hit;
		if (req.mode === 'navigate') {
			const page = await caches.match(OFFLINE_PAGE, { cacheName: SHELL });
			if (page) return page;
			return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Offline</title><p style="font:18px Georgia,serif;text-align:center;margin-top:30vh">You’re offline. <a href="/">Try again</a></p>', {
				status: 503,
				headers: { 'content-type': 'text/html; charset=utf-8' }
			});
		}
		return Response.error();
	}
}

/** Sign-in and account pages are never kept: an old copy of one is no use offline. */
const UNSAVED = ['/login', '/logout', '/setup', '/register', '/reset/', '/forgot', '/auth/', '/welcome', OFFLINE_PAGE];

/**
 * Real pages only: never redirects to sign-in, errors, downloads, or a page the server marks no-store.
 * SvelteKit marks every page's data no-store, for the browser's HTTP cache; keeping it here, for this
 * device only and cleared on sign-out, is the point of the offline kitchen.
 */
function keepable(res: Response, data: boolean) {
	const p = new URL(res.url).pathname;
	if (UNSAVED.some((u) => p.startsWith(u))) return false;
	if (!data && /no-store/i.test(res.headers.get('cache-control') ?? '')) return false;
	return res.ok && !res.redirected && res.type === 'basic' && !/attachment/i.test(res.headers.get('content-disposition') ?? '');
}

async function save(cache: Cache, req: Request, url: URL, res: Response, data: boolean, gen: number) {
	if (data) {
		// A signed-out data request answers 200 with a redirect inside; keep the good copy instead.
		const body = await res.clone().text();
		if (body.startsWith('{"type":"redirect"') || gen !== generation) return;
		await cache.put(req, res);
		await saveWholeData(cache, url, gen);
	} else if (gen === generation) await cache.put(req, res);
	await trim(PAGES);
}

const wholeInFlight = new Map<string, Promise<void>>();

/**
 * Moving between pages inside the app asks only for the parts that changed (`x-sveltekit-invalidated=001`),
 * which can't be replayed from a different page later. So whenever a page's partial data is saved, its
 * whole data is saved again too, and any offline visit can use that. The old whole copy goes first, so
 * an offline visit never gets data older than the newest saved for that page.
 */
function saveWholeData(cache: Cache, url: URL, gen: number): Promise<void> {
	const bits = url.searchParams.get(INVALIDATED);
	if (!bits || !bits.includes('0')) return Promise.resolve();
	const whole = new URL(url);
	whole.searchParams.set(INVALIDATED, '1'.repeat(bits.length));
	// Hovering a link and then clicking it saves the same partial data twice: fetch the whole once.
	const pending = wholeInFlight.get(whole.href);
	if (pending) return pending;
	const job = (async () => {
		await cache.delete(whole.href);
		try {
			const res = await fetch(whole.href, { credentials: 'same-origin' });
			if (keepable(res, true) && !(await res.clone().text()).startsWith('{"type":"redirect"') && gen === generation) await cache.put(whole.href, res);
		} catch {
			/* offline again: the partial copy still serves this page */
		}
	})().finally(() => wholeInFlight.delete(whole.href));
	wholeInFlight.set(whole.href, job);
	return job;
}

/** The exact data asked for, or a saved answer that holds at least those parts. */
async function savedData(cache: Cache, url: URL) {
	const exact = await cache.match(url.href);
	if (exact) return exact;
	for (const key of await cache.keys()) {
		if (coversRequest(new URL(key.url), url)) return cache.match(key);
	}
	return undefined;
}

let offlineRefreshed = 0;
/** Keeps the offline page in the reader's current language, at most once an hour. */
async function refreshOfflinePage() {
	if (Date.now() - offlineRefreshed < 3_600_000) return;
	offlineRefreshed = Date.now();
	await saveOfflinePage(await caches.open(SHELL));
}

async function saveOfflinePage(c: Cache) {
	const gen = generation;
	try {
		// Same-origin credentials, so a sign-in proxy in front of the server lets it through.
		const res = await fetch(OFFLINE_PAGE, { credentials: 'same-origin' });
		if (res.ok && !res.redirected && gen === generation) await c.put(OFFLINE_PAGE, res);
	} catch {
		/* keep the old one, if any */
	}
}

async function trim(name: string) {
	const c = await caches.open(name);
	const keys = await c.keys();
	const over = keys.length - LIMITS[name];
	if (over > 0) await Promise.all(keys.slice(0, over).map((k) => c.delete(k)));
}

sw.addEventListener('message', (e) => {
	// Sent on sign-out (and on the sign-in page) so the next person on this device doesn't see cached pages
	// The offline page goes too: it was rendered for whoever was signed in. The next page visit fetches a new one.
	if (e.data !== 'clear') return;
	offlineRefreshed = 0;
	generation++;
	e.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(IMAGES), caches.open(SHELL).then((c) => c.delete(OFFLINE_PAGE))]));
});

// A cook-mode timer notification brings the cooking tab back to the front.
sw.addEventListener('notificationclick', (e) => {
	e.notification.close();
	const target = (e.notification.data as { url?: string } | null)?.url ?? '/';
	e.waitUntil(
		(async () => {
			const open = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			// Only the recipe's own tab: focusing some other page wouldn't take you back to the timer.
			const same = open.find((c) => new URL(c.url).pathname === new URL(target, sw.location.origin).pathname);
			if (same) return same.focus();
			return sw.clients.openWindow(target);
		})()
	);
});
