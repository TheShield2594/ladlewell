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
	/** Who is signed in. Remembered with the ops, so on a shared device they're never sent as someone else. */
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
}

/** The most ops the server takes in one request. */
export const MAX_OPS = 500;

const QUEUE = 'ladlewell:queue:';
/** `ladlewell:queue:{id}` — one storage key per list. */
export function queueKey(listId: string) {
	return QUEUE + listId;
}
const ownerKey = (listId: string) => `ladlewell:queue-user:${listId}`;
const sentKey = (listId: string) => `ladlewell:sent:${listId}`;

/** Ops the server has applied, and its clock when it had. */
interface Sent {
	at: number;
	ops: ListOp[];
}

/** The lists being sent right now, whoever is sending them: the list's own page or the app in the background. */
const sending = new WeakMap<QueueStore, Map<string, Promise<void>>>();

/**
 * Whether an answer means these ops will never be taken. Only when Ladlewell itself says so, in JSON: a proxy
 * answers 404 for a server that is restarting. Signed out (401), refused by a proxy (403) and "later" can all pass.
 */
const isFinal = (res: Response) => res.status >= 400 && res.status < 500 && ![401, 403, 408, 425, 429].includes(res.status) && !!res.headers.get('content-type')?.includes('application/json');

/**
 * One shopping list's offline op queue. Ops are stored locally and replayed in order,
 * oldest first. There is no merging: each op is kept exactly as queued — the server
 * treats every op as safe to apply twice.
 */
export function offlineQueue(opts: OfflineQueueOpts) {
	const store = () => opts.store ?? localStorage;
	const read = (id = opts.listId()): ListOp[] => JSON.parse(store().getItem(queueKey(id)) ?? '[]');
	const readSent = (id: string): Sent[] => JSON.parse(store().getItem(sentKey(id)) ?? '[]');
	/** The count last reported, to notice when someone else sent this list's ops. */
	let told = 0;
	const report = (n: number) => opts.onPending?.((told = n));

	/** Queue an op and try to send everything straight away. */
	function enqueue(op: ListOp) {
		const id = opts.listId();
		const q = read(id);
		q.push(op);
		store().setItem(queueKey(id), JSON.stringify(q));
		const user = opts.user?.();
		if (user) store().setItem(ownerKey(id), user);
		report(q.length);
		void flush();
	}

	function drop(id: string) {
		for (const key of [queueKey(id), ownerKey(id), sentKey(id)]) store().removeItem(key);
	}

	/** Take sent ops off the front. Another tab may have done so already, so only those still there go. */
	function shift(id: string, batch: ListOp[]): number {
		const q = read(id);
		let n = 0;
		while (n < batch.length && n < q.length && JSON.stringify(q[n]) === JSON.stringify(batch[n])) n++;
		store().setItem(queueKey(id), JSON.stringify(q.slice(n)));
		return q.length - n;
	}

	let flushing = false;
	async function flush(): Promise<void> {
		if (flushing) return;
		// The list on screen may change while a POST is out; what comes back still belongs to this one.
		const id = opts.listId();
		const current = () => opts.listId() === id;
		const q = read(id);
		if (!q.length) {
			// Sent by the app or another tab since the count was last shown.
			if (told) {
				report(0);
				await opts.onDrained?.();
			}
			return;
		}
		if (told !== q.length) report(q.length);
		const s = store();
		if (!sending.has(s)) sending.set(s, new Map());
		const busy = sending.get(s)!;
		const other = busy.get(id);
		if (other) return void other.then(() => (current() ? flush() : undefined));
		flushing = true;
		let done!: () => void;
		busy.set(id, new Promise((r) => (done = r)));
		try {
			// Read again each time, so what's queued while a POST or the reload is out goes too, not at the next timer.
			for (let batch; (batch = read(id).slice(0, MAX_OPS)).length; ) {
				const res = await (opts.fetch ?? fetch)(`/api/lists/${id}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(batch) });
				if (isFinal(res)) {
					drop(id);
					if (current()) report(0);
					await opts.onRefused?.(res.status);
					return;
				}
				// Sent on to a sign-in page, it reached no list.
				if (!res.ok || res.redirected) return;
				const at = (await res.json().catch(() => null))?.at;
				if (typeof at === 'number') s.setItem(sentKey(id), JSON.stringify([...readSent(id), { at, ops: batch }].slice(-50)));
				// Ops queued while the POST was in flight sit after the ones just sent, so keep those.
				const left = shift(id, batch);
				if (!current()) continue;
				report(left);
				opts.onOnline?.(true);
				// Once everything is saved, reload so names, plurals and aisles come from the records.
				if (!left) await opts.onDrained?.();
			}
		} catch {
			opts.onOnline?.(false);
		} finally {
			flushing = false;
			busy.delete(id);
			done();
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
		if (!newer.length) store().removeItem(sentKey(id));
		else if (newer.length < sent.length) store().setItem(sentKey(id), JSON.stringify(newer));
		return [...newer.flatMap((x) => x.ops), ...read(id)];
	}

	/** Drop every queued op without sending it. */
	function clear() {
		drop(opts.listId());
	}

	return { enqueue, flush, missingFrom, size: (): number => read().length, clear };
}

/**
 * Send what this person left waiting, on every list, whichever page is open. Queues that aren't known to be theirs
 * are left for the list's own page.
 */
export async function sendQueues(user: string, opts: { store?: QueueStore & { length: number; key(n: number): string | null }; fetch?: typeof fetch; onRefused?: (status: number) => void } = {}): Promise<void> {
	const store = opts.store ?? localStorage;
	const ids = Array.from({ length: store.length }, (_, n) => store.key(n) ?? '').filter((k) => k.startsWith(QUEUE)).map((k) => k.slice(QUEUE.length));
	for (const id of ids) {
		if (store.getItem(ownerKey(id)) !== user) continue;
		await offlineQueue({ listId: () => id, user: () => user, store, fetch: opts.fetch, onRefused: opts.onRefused }).flush();
	}
}
