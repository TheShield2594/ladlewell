import { describe, expect, it, vi } from 'vitest';
import { MAX_OPS, offlineQueue, queueKey, sendQueues, type QueueStore } from './offline-queue';
import type { ListOp } from './types';

/** A localStorage stand-in: the queue only reads, writes and removes one key. */
function fakeStore() {
	const m = new Map<string, string>();
	return {
		getItem: (k) => m.get(k) ?? null,
		setItem: (k, v) => m.set(k, v),
		removeItem: (k) => void m.delete(k),
		get length() { return m.size; },
		key: (n) => [...m.keys()][n] ?? null
	} satisfies QueueStore & { length: number; key(n: number): string | null };
}

/** Resolves when the test says so, so a flush can be held in flight. */
function gate() {
	let open!: () => void;
	const promise = new Promise<void>((r) => (open = r));
	return { promise, open };
}

const ok = () => new Response(null, { status: 200 });
const said = (body: unknown, status = 200) => Response.json(body, { status });
const check = (id: string, checked = true): ListOp => ({ op: 'check', id, checked });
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

	it('says when an Undo came too late, and doesn’t show that item again', async () => {
		const store = fakeStore();
		const onGone = vi.fn();
		const q = offlineQueue({ listId: () => 'l1', store, fetch: async () => said({ ok: true, at: 100, gone: ['a'] }), onGone });
		q.enqueue({ op: 'restore', id: 'a' }, { op: 'restore', id: 'b' });
		await settle();
		expect(onGone.mock.calls).toEqual([[['a']]]);
		expect(q.missingFrom(50)).toEqual([{ op: 'restore', id: 'b' }]);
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

	it('keeps ops queued while a POST is in flight, and sends them right after it', async () => {
		const store = fakeStore();
		const g = gate();
		const bread: ListOp = { op: 'add', id: 'b', text: 'Bread' };
		const sent: ListOp[][] = [];
		let kept: ListOp[] = [];
		const q = offlineQueue({
			listId: () => 'l1',
			store,
			fetch: async (_url, init) => {
				sent.push(JSON.parse(String(init!.body)));
				if (sent.length === 1) await g.promise;
				else kept = JSON.parse(store.getItem('ladlewell:queue:l1') ?? '[]');
				return ok();
			}
		});
		q.enqueue(check('a'));
		q.enqueue(bread);
		expect(sent).toEqual([[check('a')]]); // the second op joined the queue, not the POST in flight
		g.open();
		await settle();
		expect(kept).toEqual([bread]);
		expect(sent).toEqual([[check('a')], [bread]]);
		expect(q.size()).toBe(0);
	});

	it('sends what is queued while the list reloads', async () => {
		const g = gate();
		const sent: ListOp[][] = [];
		let reloads = 0;
		const q = offlineQueue({ listId: () => 'l1', store: fakeStore(), fetch: async (_url, init) => { sent.push(JSON.parse(String(init!.body))); return ok(); }, onDrained: () => (reloads++ ? undefined : g.promise) });
		q.enqueue(check('a'));
		await settle();
		q.enqueue(check('b'));
		g.open();
		await settle();
		expect(sent).toEqual([[check('a')], [check('b')]]);
		expect(q.size()).toBe(0);
	});

	it('sends what is queued during a reload for changes another tab sent', async () => {
		const g = gate();
		const store = fakeStore();
		const sent: ListOp[][] = [];
		let up = false;
		const q = offlineQueue({ listId: () => 'l1', store, fetch: async (_url, init) => { if (!up) throw new Error('offline'); sent.push(JSON.parse(String(init!.body))); return ok(); }, onDrained: () => g.promise });
		q.enqueue(check('a'));
		await settle();
		store.setItem(queueKey('l1'), '[]');
		up = true;
		void q.flush();
		await settle();
		q.enqueue(check('b'));
		const waiting = q.flush();
		g.open();
		await waiting;
		expect([sent, q.size()]).toEqual([[[check('b')]], 0]);
	});

	it('sends once when flushed while already sending, and both wait for the answer', async () => {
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
		let done = false;
		const both = Promise.all([q.flush(), q.flush()]).then(() => (done = true));
		await settle();
		expect([calls, done, q.size()]).toEqual([1, false, 1]);
		g.open();
		await both;
		expect([calls, q.size()]).toEqual([1, 0]);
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

describe('sending what waits', () => {
	const fill = (store: QueueStore, id: string, ops: ListOp[], user?: string) => {
		store.setItem(queueKey(id, user), JSON.stringify(ops));
	};
	const many = Array.from({ length: MAX_OPS * 2 + 100 }, (_, n) => check(String(n)));

	it('goes in batches the server takes whole, and keeps what a dropped connection left', async () => {
		const store = fakeStore();
		fill(store, 'l1', many);
		const sent: ListOp[][] = [];
		let up = false;
		const q = offlineQueue({ listId: () => 'l1', store, fetch: async (_u, init) => {
			if (sent.length === 1 && !up) throw new Error('offline');
			sent.push(JSON.parse(String(init?.body)));
			return ok();
		} });
		await q.flush();
		expect(q.size()).toBe(MAX_OPS + 100);
		up = true;
		await q.flush();
		expect(sent.map((b) => b.length)).toEqual([MAX_OPS, MAX_OPS, 100]);
		expect(sent.flat()).toEqual(many);
		expect(q.size()).toBe(0);
	});

	it('gives up on a list that is gone, but not on a proxy’s 404 or a lost sign-in', async () => {
		const store = fakeStore();
		fill(store, 'l1', [check('a')]);
		let answer = new Response('404 page not found', { status: 404 });
		const onRefused = vi.fn();
		const onPending = vi.fn();
		const q = offlineQueue({ listId: () => 'l1', store, fetch: async () => answer, onRefused, onPending });
		await q.flush();
		answer = said({ error: 'Not signed in' }, 401);
		await q.flush();
		expect([q.size(), onRefused.mock.calls.length]).toEqual([1, 0]);
		answer = said({ message: 'Not Found' }, 404);
		await q.flush();
		expect(q.size()).toBe(0);
		expect(onPending).toHaveBeenLastCalledWith(0);
		expect(onRefused).toHaveBeenCalledWith(404);
	});

	it('writes the answer to the list it was for when another is opened meanwhile', async () => {
		const store = fakeStore();
		fill(store, 'l1', [check('a')]);
		fill(store, 'l2', [check('b')]);
		const g = gate();
		let id = 'l1';
		const q = offlineQueue({ listId: () => id, store, fetch: async () => (await g.promise, ok()) });
		const flight = q.flush();
		id = 'l2';
		g.open();
		await flight;
		expect([store.getItem(queueKey('l1')), q.size()]).toEqual(['[]', 1]);
	});

	it('sends each list once when its page and the app both try, and tells the page', async () => {
		const store = fakeStore();
		fill(store, 'l1', [check('a')], 'me');
		const g = gate();
		const post = vi.fn(async () => (await g.promise, ok()));
		const app = sendQueues('me', { store, fetch: post });
		const onPending = vi.fn();
		const onDrained = vi.fn();
		const q = offlineQueue({ listId: () => 'l1', user: () => 'me', store, fetch: post, onPending, onDrained });
		const flight = q.flush();
		expect(onPending).toHaveBeenLastCalledWith(1);
		g.open();
		await Promise.all([app, flight]);
		expect(post).toHaveBeenCalledTimes(1);
		expect(onPending).toHaveBeenLastCalledWith(0);
		expect(onDrained).toHaveBeenCalledTimes(1);
	});

	it('sends every list from any page, but never someone else’s', async () => {
		const store = fakeStore();
		fill(store, 'l1', [check('a')], 'me');
		fill(store, 'l2', [check('b')], 'me');
		fill(store, 'l3', [check('c')], 'other');
		fill(store, 'l4', [check('d')]);
		const urls: string[] = [];
		await sendQueues('me', { store, fetch: async (u) => (urls.push(String(u)), ok()) });
		expect(urls).toEqual(['/api/lists/l1', '/api/lists/l2']);
	});

	it('knows which changes an older copy of the list lacks', async () => {
		const store = fakeStore();
		const q = offlineQueue({ listId: () => 'l1', store, fetch: async () => said({ ok: true, at: 100 }) });
		q.enqueue(check('a'));
		await settle();
		store.setItem(queueKey('l1'), JSON.stringify([check('b')]));
		expect(q.missingFrom(50)).toEqual([check('a'), check('b')]);
		expect(q.missingFrom(101)).toEqual([check('b')]);
		expect(q.missingFrom(50)).toEqual([check('b')]);
	});

	it('says whose changes they are, and keeps them when someone else is signed in by now', async () => {
		const store = fakeStore();
		store.setItem(queueKey('l1', 'me'), JSON.stringify([check('a')]));
		const headers: unknown[] = [];
		const onRefused = vi.fn();
		const q = offlineQueue({ listId: () => 'l1', user: () => 'me', store, onRefused, fetch: async (_u, init) => (headers.push((init!.headers as Record<string, string>)['x-ladlewell-user']), said({ message: 'someone else' }, 409)) });
		await q.flush();
		expect([headers, q.size(), onRefused.mock.calls.length]).toEqual([['me'], 1, 0]);
		// And the other person sees none of it on the same list.
		const theirs = offlineQueue({ listId: () => 'l1', user: () => 'you', store, fetch: async () => ok() });
		expect([theirs.size(), theirs.missingFrom(0)]).toEqual([0, []]);
	});

	it('takes over what was queued before queues had names', async () => {
		const store = fakeStore();
		store.setItem(queueKey('l1'), JSON.stringify([check('a')]));
		const sent: ListOp[] = [];
		const q = offlineQueue({ listId: () => 'l1', user: () => 'me', store, fetch: async (_u, init) => (sent.push(...JSON.parse(String(init!.body))), ok()) });
		q.enqueue(check('b'));
		await settle();
		expect(sent).toEqual([check('a'), check('b')]);
		expect(store.getItem(queueKey('l1'))).toBeNull();
	});

	it('waits for another tab, and doesn’t repeat what that one sent', async () => {
		const store = fakeStore();
		store.setItem(queueKey('l1'), JSON.stringify([check('a')]));
		const lease = `ladlewell:sending:${queueKey('l1')}`;
		store.setItem(lease, `tab2 ${Date.now() + 20_000}`);
		const post = vi.fn(async () => ok());
		const onPending = vi.fn();
		const flight = offlineQueue({ listId: () => 'l1', store, fetch: post, onPending }).flush();
		await settle();
		expect(post).not.toHaveBeenCalled();
		store.setItem(queueKey('l1'), '[]');
		store.removeItem(lease);
		await flight;
		expect(post).not.toHaveBeenCalled();
		expect(onPending).toHaveBeenLastCalledWith(0);
		// One left by a tab that was closed runs out.
		store.setItem(queueKey('l1'), JSON.stringify([check('b')]));
		store.setItem(lease, `tab3 ${Date.now() - 1}`);
		await offlineQueue({ listId: () => 'l1', store, fetch: post }).flush();
		expect(post).toHaveBeenCalledTimes(1);
		expect(store.getItem(lease)).toBeNull();
	});

	it('moves on when storage has no room to remember what was sent', async () => {
		const store = fakeStore();
		const set = store.setItem;
		store.setItem = (k, v) => { if (k.startsWith('ladlewell:sent:')) throw new Error('full'); return set(k, v); };
		const post = vi.fn(async () => said({ ok: true, at: 1 }));
		const onOnline = vi.fn();
		const q = offlineQueue({ listId: () => 'l1', store, fetch: post, onOnline });
		q.enqueue(check('a'));
		await settle();
		expect([q.size(), post.mock.calls.length, onOnline.mock.calls]).toEqual([0, 1, [[true]]]);
	});
});
