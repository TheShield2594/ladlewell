/**
 * Counts how often something happens per key (an account, an address), so it can be refused past a number of times.
 * The count starts again `minutes` after its first. Kept in memory: a restart only forgives early.
 */
export function limiter(max: number, minutes: number, size = 10_000) {
	const seen = new Map<string, { n: number; until: number }>();
	const current = (key: string, now: number) => {
		const e = seen.get(key);
		return e && e.until > now ? e : null;
	};
	return {
		/** Whether the key has used up its times for now. */
		full: (key: string, now = Date.now()) => (current(key, now)?.n ?? 0) >= max,
		/** Count one. False when that is one too many. */
		take(key: string, now = Date.now()): boolean {
			const e = current(key, now);
			if (e) return ++e.n <= max;
			if (seen.size >= size) {
				for (const [k, v] of seen) if (v.until <= now) seen.delete(k);
				// Still full: forget the oldest rather than grow without bound.
				for (const k of [...seen.keys()].slice(0, Math.max(0, seen.size - size + size / 10))) seen.delete(k);
			}
			seen.delete(key);
			seen.set(key, { n: 1, until: now + minutes * 60_000 });
			return max >= 1;
		},
		clear: (key: string) => void seen.delete(key)
	};
}

const waiting = new Map<string, Promise<unknown>>();

/** Run `fn` after every earlier call with the same key is done, so what one counts is there for the next to see. */
export async function oneAtATime<T>(key: string, fn: () => Promise<T>): Promise<T> {
	const before = waiting.get(key);
	const mine = (async () => {
		await before?.catch(() => {});
		return fn();
	})();
	waiting.set(key, mine);
	try {
		return await mine;
	} finally {
		if (waiting.get(key) === mine) waiting.delete(key);
	}
}
