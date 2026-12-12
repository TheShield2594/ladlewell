import { describe, expect, it } from 'vitest';
import { cleanExtras } from './extras';

describe('cleanExtras', () => {
	it('takes objects, pairs and Mealie backup rows, keeping order and the first of a repeated key', () => {
		expect(cleanExtras({ b: '1', a: 2 })).toEqual({ b: '1', a: '2' });
		expect(cleanExtras([[' Freezes  well ', 'yes'], ['Freezes well', 'no'], ['', 'x']])).toEqual({ 'Freezes well': 'yes' });
		expect(cleanExtras([{ key_name: 'k', value: 'v' }])).toEqual({ k: 'v' });
		expect(cleanExtras(null)).toEqual({});
	});
	it('treats __proto__ as an ordinary key', () => {
		const out = cleanExtras([['__proto__', 'x']]);
		expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
		expect(Object.keys(out)).toEqual(['__proto__']);
	});
});
