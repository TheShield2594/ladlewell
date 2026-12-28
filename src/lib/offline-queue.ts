import type { ListOp } from '$lib/types';

/** The storage surface the queue needs: localStorage in the browser, the same three methods in tests. */
export interface QueueStore {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface OfflineQueueOpts {
	/** Which list's ops this queue replays; re-read on every call so navigating between lists picks up the new id. */
	listId: () => string;
	/** Whose page this is. Their ops are kept apart from other people's, and the server takes them from no one else. */
	user?: () => string | null | undefined;
	/** Storage holding the ops. Defaults to the browser's localStorage. */
	store?: QueueStore;
	/** POSTs the ops to the server. Defaults to the global fetch. */
	fetch?: typeof fetch;
	/** Called whenever the count of unsent ops changes. */
	onPending?: (n: number) => void;
	/** Called with false when a POST cannot reach the server, true after one does. */
	onOnline?: (up: boolean) => void;
	/** Called when the queue empties after a successful replay, so fresh names and aisles can be reloaded. */
	onDrained?: () => void | Promise<void>;
	/** Called when the server turned the ops down for good (the list is gone, say) and they were dropped. */
	onRefused?: (status: number) => void | Promise<void>;
	/** Called when the server took the ops, but had already forgotten items that an Undo among them asked for. */
	onGone?: (ids: string[]) => void;
}

/** The most ops the server takes in one request. */
export const MAX_OPS = 500;

const QUEUE = 'ladlewell:queue:';
/** One storage key per list and person, so on a shared device nobody sees or sends someone else's changes. */
export function queueKey(listId: string, user?: string | null) {
	return QUEUE + listId + (user ? `:${user}` : '');
}
const sentKey = (listId: string, user?: string | null) => queueKey(listId, user).replace(QUEUE, 'ladlewell:sent:');

/** Says whose changes these are. The page can still show one account when another tab has signed in as someone else. */
export const USER_HEADER = 'x-ladlewell-user';

/** Ops the server has applied, and its clock when it had. */
interface Sent {
	at: number;
	ops: ListOp[];
}

/** How long one request may take, and so how long a closed tab can hold the others up. */
const SEND_MS = 20_000;

/**
 * Run `job` while no other tab sends the same queue: a repeat that arrives late would undo a newer tick. Browsers
 * have locks for this, but only over HTTPS; elsewhere it's a note in storage that runs out by itself.
 */
async function alone(name: string, store: QueueStore | undefined, job: (renew: () => void) => Promise<void>): Promise<void> {
	if (!store && navigator.locks) return void (await navigator.locks.request(name, () => job(() => {})));
	const s = store ?? localStorage;
	const key = `ladlewell:sending:${name}`;
	const me = Math.random().toString(36).slice(2);
	const held = () => { const [who, until] = (s.getItem(key) ?? '').split(' '); return !!who && who !== me && +until > Date.now(); };
	while (held()) await new Promise((r) => setTimeout(r, 200));
	const renew = () => s.setItem(key, `${me} ${Date.now() + SEND_MS + 1000}`);
	renew();
	try {
		await job(renew);
	} finally {
		if (!held()) s.removeItem(key);
	}
}

/**
 * Whether an answer means these ops will never be taken. Only when Ladlewell itself says so, in JSON: a proxy
 * answers 404 for a server that is restarting. Signed out (401), refused by a proxy (403), signed in
 * as someone else (409) and "later" can all pass.
 */
const isFinal = (res: Response) => res.status >= 400 && res.status < 500 && ![401, 403, 408, 409, 425, 429].includes(res.status) && !!res.headers.get('content-type')?.includes('application/json');

/**
 * One shopping list's offline op queue. Ops are stored locally and replayed in order,
 * oldest first. There is no merging: each op is kept exactly as queued — the server
 * treats every op as safe to apply twice.
 */
export function offlineQueue(opts: OfflineQueueOpts) {
	const store = () => opts.store ?? localStorage;
	const who = () => opts.user?.();
	const parse = (key: string) => JSON.parse(store().getItem(key) ?? '[]');
	function read(id = opts.listId()): ListOp[] {
		const user = who();
		const own = parse(queueKey(id, user));
		// Queues used to be kept without a name; whoever opens the list next sends them, as before.
		const unnamed: ListOp[] = user ? parse(queueKey(id)) : [];
		if (!unnamed.length) return own;
		store().setItem(queueKey(id, user), JSON.stringify([...unnamed, ...own]));
		store().removeItem(queueKey(id));
		return [...unnamed, ...own];
	}
	const readSent = (id: string): Sent[] => parse(sentKey(id, who()));
	/** The count last reported, to notice when someone else sent this list's ops. */
	let told = 0;
	const report = (n: number) => opts.onPending?.((told = n));

	/** Queue ops and try to send everything straight away. */
	function enqueue(...ops: ListOp[]) {
		const id = opts.listId();
		const q = read(id);
		q.push(...ops);
		store().setItem(queueKey(id, who()), JSON.stringify(q));
		report(q.length);
		void flush();
	}

	function drop(id: string) {
		for (const key of [queueKey(id, who()), sentKey(id, who())]) store().removeItem(key);
	}

	/** Take sent ops off the front. Another tab may have done so already, so only those still there go. */
	function shift(id: string, batch: ListOp[]): number {
		const q = read(id);
		let n = 0;
		while (n < batch.length && n < q.length && JSON.stringify(q[n]) === JSON.stringify(batch[n])) n++;
		store().setItem(queueKey(id, who()), JSON.stringify(q.slice(n)));
		return q.length - n;
	}

	/** Remember what was sent. When storage is full the oldest goes first: it only matters to an old saved copy. */
	function remember(id: string, sent: Sent) {
		for (let log = [...readSent(id), sent].slice(-50); log.length; log = log.slice(1)) {
			try {
				return store().setItem(sentKey(id, who()), JSON.stringify(log));
			} catch {
				/* full: try with less */
			}
		}
	}

	let flushing: Promise<void> | null = null;
	/** Send what's queued. Resolves once that's done or has failed; what's still there then didn't get through. */
	function flush(): Promise<void> {
		return (flushing ??= send().finally(() => (flushing = null)));
	}

	async function send(): Promise<void> {
		// The list on screen may change while a POST is out; what comes back still belongs to this one.
		const id = opts.listId();
		const current = () => opts.listId() === id;
		const q = read(id);
		if (!q.length) {
			// Sent by the app or another tab since the count was last shown.
			if (told) {
				report(0);
				await opts.onDrained?.();
				// What was queued during the reload joined this flush, so it goes now.
				if (current() && read(id).length) return send();
			}
			return;
		}
		if (told !== q.length) report(q.length);
		try {
			await alone(queueKey(id, who()), opts.store, async (renew) => {
				// Read again each time, so what's queued while a POST or the reload is out goes too, not at the next timer.
				for (let batch; (batch = read(id).slice(0, MAX_OPS)).length; ) {
					renew();
					const user = who();
					const res = await (opts.fetch ?? fetch)(`/api/lists/${id}`, {
						method: 'POST',
						headers: { 'content-type': 'application/json', accept: 'application/json', ...(user ? { [USER_HEADER]: user } : {}) },
						body: JSON.stringify(batch),
						signal: AbortSignal.timeout(SEND_MS)
					});
					if (isFinal(res)) {
						drop(id);
						if (current()) report(0);
						await opts.onRefused?.(res.status);
						return;
					}
					// Sent on to a sign-in page, it reached no list.
					if (!res.ok || res.redirected) return;
					const { at, gone } = (await res.json().catch(() => null)) ?? {};
					const lost: string[] = Array.isArray(gone) ? gone : [];
					// Ops queued while the POST was in flight sit after the ones just sent, so keep those.
					const left = shift(id, batch);
					if (typeof at === 'number') remember(id, { at, ops: batch.filter((o) => !(o.op === 'restore' && lost.includes(o.id))) });
					if (lost.length) opts.onGone?.(lost);
					if (!current()) continue;
					report(left);
					opts.onOnline?.(true);
					// Once everything is saved, reload so names, plurals and aisles come from the records.
					if (!left) await opts.onDrained?.();
				}
				// Another tab sent it while this one waited.
				if (told && current()) {
					report(0);
					await opts.onDrained?.();
				}
			});
		} catch {
			opts.onOnline?.(false);
		}
	}

	/**
	 * This device's changes that a copy of the list read at `loadedAt` (the server's clock) doesn't have: those
	 * waiting to be sent, and those sent since. A saved copy shown on a weak signal can be older than either.
	 */
	function missingFrom(loadedAt: number): ListOp[] {
		const id = opts.listId();
		const sent = readSent(id);
		const newer = sent.filter((x) => x.at >= loadedAt);
		if (!newer.length) store().removeItem(sentKey(id, who()));
		else if (newer.length < sent.length) store().setItem(sentKey(id, who()), JSON.stringify(newer));
		return [...newer.flatMap((x) => x.ops), ...read(id)];
	}

	/** Drop every queued op without sending it. */
	function clear() {
		drop(opts.listId());
	}

	return { enqueue, flush, missingFrom, size: (): number => read().length, clear };
}

/** Send what this person left waiting, on every list, whichever page is open. */
export async function sendQueues(user: string, opts: { store?: QueueStore & { length: number; key(n: number): string | null }; fetch?: typeof fetch; onRefused?: (status: number) => void; onGone?: (ids: string[]) => void } = {}): Promise<void> {
	const store = opts.store ?? localStorage;
	const own = `:${user}`;
	const ids = Array.from({ length: store.length }, (_, n) => store.key(n) ?? '').filter((k) => k.startsWith(QUEUE) && k.endsWith(own)).map((k) => k.slice(QUEUE.length, -own.length));
	for (const id of ids) await offlineQueue({ ...opts, listId: () => id, user: () => user }).flush();
}
