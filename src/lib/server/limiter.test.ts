import { describe, expect, it } from 'vitest';
import { limiter, oneAtATime, slots } from './limiter';

describe('limits', () => {
	it('count per key and start again', () => {
		const l = limiter(2, 10);
		expect([l.take('a', 0), l.take('a', 1), l.take('a', 2), l.take('b', 2)]).toEqual([true, true, false, true]);
		expect([l.full('a', 3), l.full('b', 3), l.full('a', 600_000)]).toEqual([true, false, false]);
		expect(l.take('a', 600_000)).toBe(true);
		l.clear('b');
		expect(l.take('b', 3)).toBe(true);
	});

	it('hold no more keys than they may', () => {
		const l = limiter(1, 10, 100);
		for (let i = 0; i < 1000; i++) l.take(`k${i}`, 0);
		expect(l.full('k999', 1)).toBe(true);
		expect(l.full('k0', 1)).toBe(false);
	});

	it('run one after another for a key, whatever became of the last', async () => {
		const seen: string[] = [];
		const job = (name: string, ms: number, fails = false) => oneAtATime('k', async () => {
			seen.push(`${name}+`);
			await new Promise((r) => setTimeout(r, ms));
			seen.push(`${name}-`);
			if (fails) throw new Error(name);
			return name;
		}).catch(() => 'failed');
		expect(await Promise.all([job('a', 10, true), job('b', 5), job('c', 0)])).toEqual(['failed', 'b', 'c']);
		expect(seen).toEqual(['a+', 'a-', 'b+', 'b-', 'c+', 'c-']);
	});

	it('leave room for a few jobs, one a person', () => {
		const s = slots(2);
		const a = s.start('a')!;
		expect(s.start('a')).toBeNull();
		s.start('b');
		expect(s.start('c')).toBeNull();
		// Its work is done, but it's still being sent.
		a.worked();
		expect(s.start('a')).toBeNull();
		expect(s.start('c')).not.toBeNull();
		a.finished();
		a.finished();
		expect(s.start('a')).toBeNull();
	});
});
