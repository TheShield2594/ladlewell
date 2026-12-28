/**
 * Cook-mode timers, running for the whole app: they count down, chime and notify wherever you are in it.
 *
 * They're kept on the device, per person and recipe, because a phone may drop an app in the background: until
 * they've been done for an hour, or paused and forgotten for half a day. Tabs share them, and only one of them
 * sounds. Nothing here may change on the server, where every visitor would share it: only pages in a browser do.
 */
import { page } from '$app/state';
import { t } from '$lib/i18n';

/** key = step index, or -1 for a custom timer. */
export interface Timer { key: number; label: string; total: number; endsAt: number | null; left: number; done: boolean; pausedAt?: number; doneAt?: number }
/** The recipe a timer was started for, with the # of its address (the scale it's cooked at). */
export interface TimedRecipe { slug: string; name: string; hash: string }
interface Kept extends TimedRecipe { timers: Timer[] }

const HOUR = 3_600_000;
/** A tab that can't sound yet (no tap in it so far) leaves a finished timer to one that can, for this long. */
const SILENT_WAIT = 1000;

let kept = $state<Record<string, Kept>>({});
let now = $state(Date.now());
let announcement = $state('');
let prefix: string | null = null;

let ctx: AudioContext | null = null;
/** Phones only let sound start from a tap, so it's made ready when a timer starts, not when it ends. */
function readySound() {
	try {
		ctx ??= new AudioContext();
		if (ctx.state !== 'running') void ctx.resume();
	} catch { /* no sound here: it still vibrates and shows */ }
}

function chime() {
	try {
		readySound();
		[0, 0.35, 0.7].forEach((d, i) => {
			const o = ctx!.createOscillator();
			const g = ctx!.createGain();
			o.frequency.value = [880, 1175, 1568][i];
			g.gain.setValueAtTime(0.0001, ctx!.currentTime + d);
			g.gain.exponentialRampToValueAtTime(0.3, ctx!.currentTime + d + 0.02);
			g.gain.exponentialRampToValueAtTime(0.0001, ctx!.currentTime + d + 0.9);
			o.connect(g).connect(ctx!.destination);
			o.start(ctx!.currentTime + d);
			o.stop(ctx!.currentTime + d + 1);
		});
	} catch { /* as above */ }
	navigator.vibrate?.([300, 120, 300, 120, 600]);
}

export const cookPath = (slug: string) => `/r/${slug}/cook`;
/** Cook mode at a timer's step. */
export const timerHref = (r: TimedRecipe, tm: Timer) => `${cookPath(r.slug)}${tm.key >= 0 ? `?step=${tm.key}` : ''}${r.hash}`;

/**
 * Phones only show notifications through the service worker (`new Notification` throws on Android), and
 * want a PNG icon; tapping it goes to the timer's step.
 */
async function notify(r: Kept, tm: Timer, body: string) {
	if (!('Notification' in window) || Notification.permission !== 'granted') return;
	const opts: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = { body, icon: page.data.icons?.i192 ?? '/icons/icon-192.png', tag: `${r.slug}:${body}`, renotify: true, data: { url: timerHref(r, tm) }, vibrate: [200, 100, 200] };
	try {
		const reg = await navigator.serviceWorker?.getRegistration();
		if (reg) return await reg.showNotification(r.name, opts);
		new Notification(r.name, opts);
	} catch {
		/* the chime already played */
	}
}

/* ---------- on the device ---------- */

/** What's saved for a recipe. Null when nothing is; undefined when it can't be read (private mode). */
function saved(slug: string): Kept | null | undefined {
	try {
		const v = JSON.parse(localStorage.getItem(prefix + slug) ?? 'null') as Partial<Kept> | null;
		return v?.timers?.length ? { slug, name: v.name || slug, hash: v.hash ?? '', timers: v.timers } : null;
	} catch {
		return undefined;
	}
}

function save(slug: string) {
	const k = kept[slug];
	if (k && !k.timers.length) delete kept[slug];
	if (prefix === null) return;
	try {
		if (k?.timers.length) localStorage.setItem(prefix + slug, JSON.stringify({ timers: k.timers, name: k.name, hash: k.hash }));
		else localStorage.removeItem(prefix + slug);
	} catch { /* private mode: the timers still run in this tab */ }
}

/** The same recipe in another tab: what was last done there holds here too, instead of being written over. */
function sync(slug: string) {
	const s = saved(slug);
	if (s === undefined) return;
	if (!s) delete kept[slug];
	else if (JSON.stringify(s) !== JSON.stringify(kept[slug])) kept[slug] = s;
}

function savedSlugs(): string[] {
	try {
		return prefix === null ? [] : Object.keys(localStorage).filter((k) => k.startsWith(prefix!)).map((k) => k.slice(prefix!.length));
	} catch {
		return [];
	}
}

function syncAll() {
	for (const slug of new Set([...savedSlugs(), ...Object.keys(kept)])) sync(slug);
}

const fresh = (tm: Timer) => (tm.done ? (tm.doneAt ?? 0) > Date.now() - HOUR : tm.endsAt ? tm.endsAt > Date.now() - HOUR : (tm.pausedAt ?? 0) > Date.now() - 12 * HOUR);

function tick() {
	const running = Object.values(kept);
	if (!running.length) return;
	now = Date.now();
	for (const { slug } of running) {
		const due = (tm: Timer) => !!tm.endsAt && !tm.done && tm.endsAt + (ctx?.state === 'running' ? 0 : SILENT_WAIT) <= now;
		const old = (tm: Timer) => tm.done && (tm.doneAt ?? now) < now - HOUR;
		if (!kept[slug]?.timers.some((tm) => due(tm) || old(tm))) continue;
		// Another tab may have got to it first, and sounded.
		sync(slug);
		const k = kept[slug];
		if (!k) continue;
		const finished = k.timers.filter(due);
		for (const tm of finished) Object.assign(tm, { done: true, doneAt: now, left: 0, endsAt: null });
		k.timers = k.timers.filter((tm) => !old(tm));
		save(slug);
		for (const tm of finished) {
			chime();
			const here = location.pathname === cookPath(slug);
			announcement = t('{label} timer is done', { label: here ? tm.label : `${k.name}, ${tm.label}` });
			if (document.hidden) void notify(k, tm, t('{label} timer is done', { label: tm.label }));
		}
	}
}

/** Called from the root layout for whoever is signed in; the returned function stops it. */
export function runTimers(userId: string) {
	prefix = `ladlewell:timers:${userId}:`;
	kept = {};
	for (const slug of savedSlugs()) {
		const s = saved(slug);
		const timers = s?.timers.filter(fresh) ?? [];
		if (s && timers.length) kept[slug] = { ...s, timers };
		else if (s !== undefined) save(slug);
	}
	const timer = setInterval(tick, 250);
	// A timer that was already running needs a tap before its chime can sound; the next one anywhere will do.
	const tapped = () => { if (ctx?.state !== 'running' && Object.keys(kept).length) readySound(); };
	const back = () => { if (document.visibilityState === 'visible') syncAll(); };
	const stored = (e: StorageEvent) => {
		if (e.key === null) syncAll();
		else if (prefix !== null && e.key.startsWith(prefix)) sync(e.key.slice(prefix.length));
	};
	addEventListener('pointerup', tapped);
	addEventListener('keydown', tapped);
	addEventListener('storage', stored);
	document.addEventListener('visibilitychange', back);
	return () => {
		clearInterval(timer);
		removeEventListener('pointerup', tapped);
		removeEventListener('keydown', tapped);
		removeEventListener('storage', stored);
		document.removeEventListener('visibilitychange', back);
		prefix = null;
		kept = {};
	};
}

const remaining = (tm: Timer) => (tm.endsAt ? Math.max(0, (tm.endsAt - now) / 1000) : tm.left);
const find = (slug: string, key: number) => kept[slug]?.timers.find((tm) => tm.key === key);

export const timers = {
	/** Read out by a screen reader when a timer ends, alongside the chime. */
	get announcement() { return announcement; },
	of: (slug: string): Timer[] => kept[slug]?.timers ?? [],
	/** The timers of every recipe but the one given. */
	elsewhere: (slug?: string) => Object.values(kept).filter((k) => k.slug !== slug).flatMap((k) => k.timers.map((timer) => ({ recipe: k as TimedRecipe, timer }))),
	remaining,
	/** Setting a timer where there is one already replaces it. */
	start(recipe: TimedRecipe, key: number, label: string, seconds: number) {
		readySound();
		now = Date.now();
		const others = (kept[recipe.slug]?.timers ?? []).filter((tm) => tm.key !== key);
		kept[recipe.slug] = { ...recipe, timers: [...others, { key, label, total: seconds, endsAt: now + seconds * 1000, left: seconds, done: false }] };
		save(recipe.slug);
		if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission?.().catch(() => {});
	},
	/** Pause or resume. */
	toggle(slug: string, key: number) {
		readySound();
		const tm = find(slug, key);
		if (!tm) return;
		now = Date.now();
		if (tm.endsAt) Object.assign(tm, { left: remaining(tm), endsAt: null, pausedAt: now });
		else tm.endsAt = now + tm.left * 1000;
		save(slug);
	},
	/** More time; on a timer that has finished, that much from now. */
	add(slug: string, key: number, seconds: number) {
		readySound();
		const tm = find(slug, key);
		if (!tm) return;
		now = Date.now();
		if (tm.done) Object.assign(tm, { done: false, doneAt: undefined, total: seconds, left: seconds, endsAt: now + seconds * 1000 });
		else {
			tm.total += seconds;
			if (tm.endsAt) tm.endsAt += seconds * 1000;
			else tm.left += seconds;
		}
		save(slug);
	},
	remove(slug: string, key: number) {
		const k = kept[slug];
		if (!k) return;
		k.timers = k.timers.filter((tm) => tm.key !== key);
		save(slug);
	}
};
