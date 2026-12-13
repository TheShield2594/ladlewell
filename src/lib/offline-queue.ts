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
}

/** `ladlewell:queue:{id}` — one storage key per list. */
export function queueKey(listId: string) {
	return `ladlewell:queue:${listId}`;
}

/**
 * One shopping list's offline op queue. Ops are stored locally and replayed in order,
 * oldest first. There is no merging: each op is kept exactly as queued — the server
 * treats every op as safe to apply twice.
 */
export function offlineQueue(opts: OfflineQueueOpts) {
	const store = () => opts.store ?? localStorage;
	const read = (): ListOp[] => JSON.parse(store().getItem(queueKey(opts.listId())) ?? '[]');
	const write = (ops: ListOp[]) => store().setItem(queueKey(opts.listId()), JSON.stringify(ops));

	/** Queue an op and try to send everything straight away. */
	function enqueue(op: ListOp) {
		const q = read();
		q.push(op);
		write(q);
		opts.onPending?.(q.length);
		void flush();
	}

	let flushing = false;
	async function flush() {
		if (flushing) return;
		const q = read();
		if (!q.length) return;
		flushing = true;
		try {
			const res = await (opts.fetch ?? fetch)(`/api/lists/${opts.listId()}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) });
			if (res.ok) {
				// Ops queued while the POST was in flight sit after the ones just sent, so keep those.
				const rest = read().slice(q.length);
				write(rest);
				opts.onPending?.(rest.length);
				opts.onOnline?.(true);
				// Once everything is saved, reload so names, plurals and aisles come from the records.
				if (!rest.length) await opts.onDrained?.();
			}
		} catch {
			opts.onOnline?.(false);
		} finally {
			flushing = false;
		}
	}

	/** Drop every queued op without sending it. */
	function clear() {
		store().removeItem(queueKey(opts.listId()));
	}

	return { enqueue, flush, size: (): number => read().length, clear };
}
