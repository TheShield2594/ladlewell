import { describe, expect, it } from 'vitest';
import { randomId } from './plain-http';

const plain = { getRandomValues: crypto.getRandomValues.bind(crypto) } as Pick<Crypto, 'getRandomValues'>;

describe('randomId', () => {
	it('makes a version 4 UUID without crypto.randomUUID, a new one each time', () => {
		const ids = Array.from({ length: 200 }, () => randomId(plain));
		for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		expect(new Set(ids).size).toBe(200);
	});
	it('uses the browser’s own when there is one', () => {
		expect(randomId({ ...plain, randomUUID: () => 'own' })).toBe('own');
	});
});
