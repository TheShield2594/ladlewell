import { describe, expect, it, vi } from 'vitest';
import { offlineQueue, queueKey, type QueueStore } from './offline-queue';
import type { ListOp } from './types';

/** A localStorage stand-in: the queue only reads, writes and removes one key. */
function fakeStore(): QueueStore {
	const m = new Map<string, string>();
	return {
		getItem: (k) => m.get(k) ?? null,
		setItem: (k, v) => m.set(k, v),
		removeItem: (k) => m.delete(k)
	};
}

/** Resolves when the test says so, so a flush can be held in flight. */
function gate() {
	let open!: () => void;
	const promise = new Promise<void>((r) => (open = r));
	return { promise, open };
}

const ok = () => new Response(null, { status: 200 });
const settle = () => new Promise((r) => setTimeout(r));

describe('offlineQueue', () => {
	it('keys one storage slot per list', () => {
		expect(queueKey('l1')).toBe('ladlewell:queue:l1');
	});

	it('enqueues an op, sends it once and drains', async () => {
		const store = fakeStore();
		const onPending = vi.fn();
		const onDrained = vi.fn();
		const sent: ListOp[][] = [];
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async (_url, init) => {
				sent.push(JSON.parse(String(init?.body)));
				return ok();
			},
			onPending,
			onDrained
		});
		expect(q.size()).toBe(0);
		q.enqueue({ op: 'check', id: 'a', checked: true });
		expect(onPending).toHaveBeenLastCalledWith(1);
		await settle();
		expect(sent).toEqual([[{ op: 'check', id: 'a', checked: true }]]);
		expect(store.getItem('ladlewell:queue:l1')).toBe('[]');
		expect(onPending).toHaveBeenLastCalledWith(0);
		expect(onDrained).toHaveBeenCalledTimes(1);
		expect(q.size()).toBe(0);
	});

	it('replays stored ops in order, oldest first', async () => {
		const store = fakeStore();
		const ops: ListOp[] = [
			{ op: 'add', id: 'x', text: 'Milk' },
			{ op: 'check', id: 'x', checked: true },
			{ op: 'delete', id: 'x' }
		];
		store.setItem('ladlewell:queue:l1', JSON.stringify(ops));
		const sent: ListOp[][] = [];
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async (_url, init) => {
				sent.push(JSON.parse(String(init?.body)));
				return ok();
			}
		});
		expect(q.size()).toBe(3);
		await q.flush();
		expect(sent).toEqual([ops]);
		expect(store.getItem('ladlewell:queue:l1')).toBe('[]');
	});

	it('does not merge duplicate ops — each is kept and sent', async () => {
		const store = fakeStore();
		const ops: ListOp[] = [
			{ op: 'check', id: 'a', checked: true },
			{ op: 'check', id: 'a', checked: true }
		];
		store.setItem('ladlewell:queue:l1', JSON.stringify(ops));
		const sent: ListOp[][] = [];
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async (_url, init) => {
				sent.push(JSON.parse(String(init?.body)));
				return ok();
			}
		});
		await q.flush();
		expect(sent).toEqual([ops]);
	});

	it('keeps ops queued while a POST is in flight', async () => {
		const store = fakeStore();
		const g = gate();
		let calls = 0;
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async () => {
				calls++;
				if (calls === 1) await g.promise;
				return ok();
			}
		});
		q.enqueue({ op: 'check', id: 'a', checked: true });
		q.enqueue({ op: 'add', id: 'b', text: 'Bread' });
		expect(calls).toBe(1); // the second op joined the queue, not the POST in flight
		g.open();
		await settle();
		const stored: ListOp[] = JSON.parse(store.getItem('ladlewell:queue:l1') ?? '[]');
		expect(stored).toEqual([{ op: 'add', id: 'b', text: 'Bread' }]);
		expect(q.size()).toBe(1);
	});

	it('ignores a flush while one is already in flight', async () => {
		const store = fakeStore();
		const g = gate();
		let calls = 0;
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async () => {
				calls++;
				await g.promise;
				return ok();
			}
		});
		q.enqueue({ op: 'check', id: 'a', checked: true });
		await q.flush();
		await q.flush();
		expect(calls).toBe(1);
		g.open();
		await settle();
		expect(store.getItem('ladlewell:queue:l1')).toBe('[]');
	});

	it('keeps the ops and goes offline when the POST throws, then retries in order', async () => {
		const store = fakeStore();
		const onOnline = vi.fn();
		const onDrained = vi.fn();
		const sent: ListOp[][] = [];
		let down = true;
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async (_url, init) => {
				if (down) throw new Error('offline');
				sent.push(JSON.parse(String(init?.body)));
				return ok();
			},
			onOnline,
			onDrained
		});
		q.enqueue({ op: 'check', id: 'a', checked: true });
		await settle();
		expect(onOnline).toHaveBeenLastCalledWith(false);
		expect(q.size()).toBe(1);
		expect(onDrained).not.toHaveBeenCalled();
		down = false;
		await q.flush();
		expect(sent).toEqual([[{ op: 'check', id: 'a', checked: true }]]);
		expect(store.getItem('ladlewell:queue:l1')).toBe('[]');
		expect(onOnline).toHaveBeenLastCalledWith(true);
		expect(onDrained).toHaveBeenCalledTimes(1);
	});

	it('keeps the ops on a failed response without flipping offline', async () => {
		const store = fakeStore();
		const onOnline = vi.fn();
		const onDrained = vi.fn();
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async () => new Response(null, { status: 500 }),
			onOnline,
			onDrained
		});
		q.enqueue({ op: 'check', id: 'a', checked: true });
		await settle();
		expect(q.size()).toBe(1);
		expect(onOnline).not.toHaveBeenCalled();
		expect(onDrained).not.toHaveBeenCalled();
	});

	it('clear drops every op without sending', async () => {
		const store = fakeStore();
		const g = gate();
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async () => {
				await g.promise;
				return ok();
			}
		});
		q.enqueue({ op: 'check', id: 'a', checked: true });
		q.clear();
		expect(store.getItem('ladlewell:queue:l1')).toBeNull();
		expect(q.size()).toBe(0);
		g.open();
		await settle();
	});

	it('follows the list id, so each list has its own queue', async () => {
		const store = fakeStore();
		let id = 'l1';
		store.setItem('ladlewell:queue:l1', JSON.stringify([{ op: 'check', id: 'a', checked: true }]));
		const q = offlineQueue({ listId: () => id, store });
		expect(q.size()).toBe(1);
		id = 'l2';
		expect(q.size()).toBe(0);
	});
});
