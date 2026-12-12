/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const SHELL = `shell-${version}`;
const PAGES = 'pages';
const IMAGES = 'images';
// The front page's photos aren't part of the app, so the installed app doesn't download them.
const ASSETS = [...build, ...files.filter((f) => !f.startsWith('/welcome/'))];

sw.addEventListener('install', (e) => {
	e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS)).then(() => sw.skipWaiting()));
});

sw.addEventListener('activate', (e) => {
	e.waitUntil(
		caches.keys()
			.then((keys) => Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k))))
			.then(() => sw.clients.claim())
	);
});

/**
 * Offline kitchen: the app shell is precached; pages and their data are network-first with the last copy as
 * a fallback, so a recipe you've opened before still opens with no signal; photos are cache-first.
 * The shopping list keeps its own offline queue (localStorage), so API calls are never cached here.
 */
sw.addEventListener('fetch', (e) => {
	const req = e.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== sw.location.origin) return;
	const p = url.pathname;
	if (p.startsWith('/api/') || p.startsWith('/logout') || p.startsWith('/settings/backups/') || p.includes('/assets/') || p.startsWith('/ical/')) return;

	if (ASSETS.includes(p)) {
		e.respondWith(caches.match(req).then((hit) => hit ?? fetch(req)));
		return;
	}
	if (p.startsWith('/images/')) {
		e.respondWith(
			caches.open(IMAGES).then(async (c) => {
				const hit = await c.match(req);
				if (hit) return hit;
				const res = await fetch(req);
				if (res.ok) c.put(req, res.clone());
				return res;
			})
		);
		return;
	}
	e.respondWith(
		(async () => {
			const cache = await caches.open(PAGES);
			try {
				const res = await fetch(req);
				// Only keep real pages, never redirects to the sign-in page
				if (res.ok && !res.redirected && res.type === 'basic') cache.put(req, res.clone());
				return res;
			} catch {
				const hit = await cache.match(req);
				if (hit) return hit;
				if (req.mode === 'navigate') {
					return new Response(
						'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Offline</title><body style="font:18px Georgia,serif;display:grid;place-items:center;height:90vh;background:#fffaef;color:#000;text-align:center"><div><h1>You’re offline</h1><p>Recipes you’ve opened before still work. Shopping lists sync when you’re back.</p><p><a href="/">Back to recipes</a></p></div>',
						{ headers: { 'content-type': 'text/html; charset=utf-8' } }
					);
				}
				throw new Error('offline');
			}
		})()
	);
});

sw.addEventListener('message', (e) => {
	// Sent on sign-out so the next person on this device doesn't see cached pages
	if (e.data === 'clear') e.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(IMAGES)]));
});
