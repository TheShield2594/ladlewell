import { describe, expect, it } from 'vitest';
import { env, envFlag, jsonList, jsonListStrict } from './json';

describe('jsonList', () => {
	it('reads a JSON array column as a list of strings', () => {
		expect(jsonList('["salt", "olive oil"]')).toEqual(['salt', 'olive oil']);
		expect(jsonList('[1, null, true]')).toEqual(['1', 'null', 'true']);
	});

	it('reads anything that isn\'t a JSON array as empty', () => {
		for (const v of ['{}', '"salt, pepper"', 'nonsense', '', 'null', null, undefined])
			expect(jsonList(v), String(v)).toEqual([]);
	});

	it('keeps entries exactly as stored unless asked to trim', () => {
		expect(jsonList('[" Salt ", "", "  "]')).toEqual([' Salt ', '', '  ']);
	});

	it('trims and drops empty entries when asked to', () => {
		expect(jsonList('[" Salt ", "", "  "]', { trim: true })).toEqual(['Salt']);
	});
});

describe('jsonListStrict', () => {
	it('reads a JSON array like jsonList does', () => {
		expect(jsonListStrict('["salt", "pepper"]', { trim: true })).toEqual(['salt', 'pepper']);
	});

	it('fails loudly on bad JSON', () => {
		expect(() => jsonListStrict('nonsense')).toThrow();
	});

	it('fails loudly on anything that isn\'t an array', () => {
		for (const v of ['{}', 'null', ''])
			expect(() => jsonListStrict(v), v).toThrow();
	});
});

describe('env', () => {
	it('reads the trimmed value, or undefined when unset or blank', () => {
		process.env.LADLEWELL_TEST_VALUE = '  x  ';
		expect(env('LADLEWELL_TEST_VALUE')).toBe('x');
		process.env.LADLEWELL_TEST_VALUE = '   ';
		expect(env('LADLEWELL_TEST_VALUE')).toBe(undefined);
		delete process.env.LADLEWELL_TEST_VALUE;
		expect(env('LADLEWELL_TEST_VALUE')).toBe(undefined);
	});
});

describe('envFlag', () => {
	it('reads 1, true, yes and on in any case as on', () => {
		for (const v of ['1', 'true', 'yes', 'on', 'TRUE', 'Yes', ' ON ']) {
			process.env.LADLEWELL_TEST_FLAG = v;
			expect(envFlag('LADLEWELL_TEST_FLAG'), v).toBe(true);
		}
		delete process.env.LADLEWELL_TEST_FLAG;
	});

	it('reads anything else as off', () => {
		for (const v of ['0', 'false', 'no', 'off', 'maybe']) {
			process.env.LADLEWELL_TEST_FLAG = v;
			expect(envFlag('LADLEWELL_TEST_FLAG'), v).toBe(false);
		}
		delete process.env.LADLEWELL_TEST_FLAG;
	});

	it('falls back to the default when the flag is unset or blank', () => {
		delete process.env.LADLEWELL_TEST_FLAG;
		expect(envFlag('LADLEWELL_TEST_FLAG')).toBe(false);
		expect(envFlag('LADLEWELL_TEST_FLAG', true)).toBe(true);
		process.env.LADLEWELL_TEST_FLAG = '   ';
		expect(envFlag('LADLEWELL_TEST_FLAG')).toBe(false);
		expect(envFlag('LADLEWELL_TEST_FLAG', true)).toBe(true);
		delete process.env.LADLEWELL_TEST_FLAG;
	});
});
