/**
 * The installed-app side of Ladlewell in the browser: the install prompt, whether we're online, update
 * checks for the service worker, and which recipes this device can open offline.
 */
import { CACHES, pagePath } from '$lib/sw-cache';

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

/** Recipes opened on this device whose page is still saved, newest first. */
export async function savedRecipes(): Promise<{ slug: string; name: string }[]> {
	if (!('caches' in window)) return [];
	let list: { slug: string; name: string }[] = [];
	try {
		list = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
	} catch {
		return [];
	}
	const saved = new Set((await (await caches.open(CACHES.pages)).keys()).map((k) => pagePath(new URL(k.url))));
	return list.filter((r) => saved.has(`/r/${r.slug}`));
}

/** How much this device holds for offline use, for Settings. */
export async function offlineStorage(): Promise<{ bytes: number | null; persisted: boolean }> {
	const est = await navigator.storage?.estimate?.().catch(() => null);
	const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
	return { bytes: est?.usage ?? null, persisted };
}

/** Forget every offline copy: on sign-out, and from Settings. */
export function clearOffline() {
	try { localStorage.removeItem(RECENT); } catch { /* nothing to clear */ }
	navigator.serviceWorker?.controller?.postMessage('clear');
}
