/**
 * The installed-app side of Ladlewell in the browser: the install prompt, whether we're online, update
 * checks for the service worker, and which recipes this device can open offline.
 */
import { preloadData } from '$app/navigation';
import { CACHES, OFFLINE_PAGE, pagePath, servesPlainLink } from '$lib/sw-cache';

interface InstallPrompt extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
	interface Window {
		/** Set by the inline script in app.html, which runs before the app does and so never misses the event. */
		__installPrompt?: InstallPrompt | null;
	}
}

const RECENT = 'ladlewell:offline-recipes';
const RECENT_MAX = 60;

let prompt = $state<InstallPrompt | null>(null);
let standalone = $state(false);
let online = $state(true);
let started = false;

export const pwa = {
	/** The browser offered to install the app and it hasn't been used yet. */
	get canInstall() { return !!prompt; },
	/** Running as an installed app (home screen, dock or app window), not in a browser tab. */
	get installed() { return standalone; },
	get online() { return online; },
	/** iPhone and iPad, where installing is Share → Add to Home Screen and there's no prompt. */
	get ios() { return typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)); },
	async install(): Promise<boolean> {
		const p = prompt;
		if (!p) return false;
		prompt = null;
		window.__installPrompt = null;
		await p.prompt();
		return (await p.userChoice).outcome === 'accepted';
	}
};

/** Called once from the root layout. */
export function startPwa() {
	if (started || typeof window === 'undefined') return;
	started = true;
	prompt = window.__installPrompt ?? null;
	addEventListener('beforeinstallprompt', (e) => (prompt = e as InstallPrompt));
	addEventListener('appinstalled', () => { prompt = null; window.__installPrompt = null; });
	const display = matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
	const readDisplay = () => (standalone = display.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
	readDisplay();
	display.addEventListener('change', readDisplay);

	online = navigator.onLine;
	addEventListener('online', () => (online = true));
	addEventListener('offline', () => (online = false));

	// An installed app keeps its offline copies: the browser may otherwise clear them when space runs low.
	// Only asked when installed, where Chrome and Safari grant it without a prompt.
	if (standalone) navigator.storage?.persist?.().catch(() => {});

	// An app left open for days never navigates, so the browser never checks for a new version on its own.
	let checked = Date.now();
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'visible' || Date.now() - checked < 30 * 60_000) return;
		checked = Date.now();
		navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
	});
}

/**
 * Coming back to the app after a while: what's on screen may have changed on someone else's phone, and an
 * installed app has no reload button. Returns the function that stops watching, for onMount.
 *
 * It asks the server for something small first: a phone says it's online before it is, and a refresh that
 * can't reach the server would swap a working page for an error. HEAD, because the service worker answers GETs from its saved copies.
 * Until the server answers it keeps trying, for as long as the page is on screen.
 */
export function onReturn(refresh: () => void) {
	let left = Date.now();
	let stopped = false;
	/** Counts the returns, so an earlier one that is still trying gives way to the latest. */
	let turn = 0;
	const seen = async () => {
		const mine = ++turn;
		if (document.visibilityState === 'hidden') return void (left = Date.now());
		if (Date.now() - left <= 20_000) return;
		const current = () => !stopped && mine === turn;
		for (let wait = 2000; current(); wait = Math.min(wait * 2, 30_000)) {
			const ok = await fetch('/healthz', { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false);
			if (ok) return void (current() && refresh());
			await new Promise((next) => setTimeout(next, wait));
		}
	};
	document.addEventListener('visibilitychange', seen);
	return () => { stopped = true; document.removeEventListener('visibilitychange', seen); };
}

const cookModeKept = new Set<string>();
/**
 * Save a recipe's cook mode for offline along with its page: it's in the kitchen that the signal goes. The page's
 * data serves getting there from the recipe, the page itself a reload. Both go through the service worker, which
 * keeps them. Once per version of a recipe, when it has been open for a moment. Returns the function that calls it off.
 */
export function keepCookMode(slug: string, version: string) {
	const key = `${slug} ${version}`;
	if (cookModeKept.has(key) || !navigator.serviceWorker?.controller) return;
	const timer = setTimeout(async () => {
		if (!navigator.onLine) return;
		cookModeKept.add(key);
		try {
			await preloadData(`/r/${slug}/cook`);
			await (await fetch(`/r/${slug}/cook`)).text();
		} catch {
			cookModeKept.delete(key);
		}
	}, 1000);
	return () => clearTimeout(timer);
}

/** Remember a recipe that was opened here, for the offline page's list. */
export function rememberRecipe(slug: string, name: string) {
	try {
		const list: { slug: string; name: string }[] = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
		const next = [{ slug, name }, ...list.filter((r) => r.slug !== slug)].slice(0, RECENT_MAX);
		localStorage.setItem(RECENT, JSON.stringify(next));
	} catch {
		/* private mode or full storage: the list is a nicety */
	}
}

/**
 * Recipes opened on this device that open offline from the offline page, newest first: only those whose
 * whole data is saved, since a partial copy can't serve a visit that starts outside the recipe pages.
 */
export async function savedRecipes(): Promise<{ slug: string; name: string }[]> {
	if (!('caches' in window)) return [];
	let list: { slug: string; name: string }[] = [];
	try {
		list = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
	} catch {
		return [];
	}
	const keys = (await (await caches.open(CACHES.pages)).keys()).map((k) => new URL(k.url));
	const saved = new Set(keys.filter(servesPlainLink).map(pagePath));
	return list.filter((r) => saved.has(`/r/${r.slug}`));
}

/** How much this device holds for offline use, for Settings. */
export async function offlineStorage(): Promise<{ bytes: number | null; persisted: boolean }> {
	const est = await navigator.storage?.estimate?.().catch(() => null);
	const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
	return { bytes: est?.usage ?? null, persisted };
}

/**
 * Forget every offline copy: on sign-out, on the sign-in page, when someone else is signed in, and from
 * Settings. The page deletes the caches itself, so it works even when no service worker controls it (after
 * a hard reload); the message also stops the worker writing back anything it fetched before. Resolves to
 * whether every copy is gone.
 */
export async function clearOffline(): Promise<boolean> {
	try { localStorage.removeItem(RECENT); } catch { /* nothing to clear */ }
	navigator.serviceWorker?.controller?.postMessage('clear');
	if (!('caches' in window)) return true;
	try {
		const shells = (await caches.keys()).filter((k) => k.startsWith('shell-'));
		await Promise.all([
			caches.delete(CACHES.pages),
			caches.delete(CACHES.images),
			...shells.map(async (k) => (await caches.open(k)).delete(OFFLINE_PAGE))
		]);
		const left = await caches.keys();
		return !left.includes(CACHES.pages) && !left.includes(CACHES.images);
	} catch {
		return false;
	}
}

/**
 * What this device keeps of the person signing out, beside the offline copies: their cook timers and which list
 * changes were sent. Changes that never reached the server stay, for them to send when they're back; they're the
 * only copy. `except` is the person now signed in.
 */
export function forgetPerson(except?: string) {
	try {
		for (const k of Object.keys(localStorage)) {
			const timers = k.startsWith('ladlewell:timers:') && !(except && k.startsWith(`ladlewell:timers:${except}:`));
			const sent = k.startsWith('ladlewell:sent:') && !(except && k.endsWith(`:${except}`));
			if (timers || sent) localStorage.removeItem(k);
		}
	} catch {
		/* no storage, so nothing was saved */
	}
}

const LAST_USER = 'ladlewell:offline-user';
/**
 * A sign-in proxy can switch who is signed in without the sign-in page ever showing, so the offline copies
 * also go whenever the signed-in account differs from the one that saved them.
 */
export function forgetOtherAccount(userId: string | null | undefined) {
	if (!userId) return;
	try {
		const last = localStorage.getItem(LAST_USER);
		if (last && last !== userId) {
			void clearOffline();
			forgetPerson(userId);
		}
		localStorage.setItem(LAST_USER, userId);
	} catch {
		/* no storage, so nothing was saved for anyone */
	}
}
