import { describe, expect, it } from 'vitest';
import { cleanScale, nextScale, panScale, scaleFromHash, withScale } from './scaling';
import { defaultUntil, repeatDates } from './repeat';

describe('scaling', () => {
	it('reads a scale, falling back to as written', () => {
		expect(cleanScale('1,5')).toBe(1.5);
		for (const bad of ['', null, 'x', '-2', 0, Infinity]) expect(cleanScale(bad)).toBe(1);
		expect(cleanScale(9999)).toBe(100);
	});
	it('scales between pans by area', () => {
		expect(panScale({ shape: 'round', a: 20 }, { shape: 'round', a: 20 })).toBe(1);
		expect(panScale({ shape: 'square', a: 20 }, { shape: 'rect', a: 20, b: 30 })).toBe(1.5);
		expect(panScale({ shape: 'round', a: 8 }, { shape: 'round', a: 9 })).toBeCloseTo(1.2656, 3);
		expect(panScale({ shape: 'rect', a: 20 }, { shape: 'round', a: 20 })).toBeNull();
	});
	it('leaves a link plain at the written amounts', () => {
		expect(withScale('/r/soup', 1)).toBe('/r/soup');
		expect(withScale('/r/soup/cook?step=2', 1.5)).toBe('/r/soup/cook?step=2#scale=1.5');
		expect(scaleFromHash('#scale=1.5')).toBe(1.5);
		expect(scaleFromHash('')).toBe(1);
	});
	it('steps up and down', () => {
		expect([nextScale(1, true), nextScale(1, false), nextScale(1.2, true), nextScale(0.25, false), nextScale(100, true)]).toEqual([1.5, 0.75, 1.5, 0.25, 100]);
	});
});

describe('repeating a meal', () => {
	it('lists every day up to the last', () => {
		expect(repeatDates('2026-12-28', 'daily', '2026-12-31')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
		expect(repeatDates('2026-12-25', 'weekly', '2027-01-08')).toEqual(['2026-12-25', '2027-01-01', '2027-01-08']);
		expect(repeatDates('2026-12-25', 'biweekly', '2027-01-09')).toEqual(['2026-12-25', '2027-01-08']);
	});
	it('keeps the 31st at the end of shorter months', () => {
		expect(repeatDates('2027-01-31', 'monthly', '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
	});
	it('gives up on a day that doesn’t exist rather than counting forever', () => {
		for (const bad of ['2027-13-01', '2027-02-30', '0000-00-00']) expect(repeatDates(bad, 'daily', '')).toEqual([bad]);
		expect(repeatDates('9999-12-31', 'daily', '9999-12-31').length).toBeLessThanOrEqual(367);
	});
	it('always has the first day, and never more than a year', () => {
		expect(repeatDates('2027-01-01', 'weekly', '2026-01-01')).toEqual(['2027-01-01']);
		expect(repeatDates('2027-01-01', 'daily', '9999-01-01')).toHaveLength(367);
		expect(repeatDates('2027-01-01', 'daily', 'nonsense')).toHaveLength(367);
		expect(defaultUntil('2027-01-01', 'weekly')).toBe('2027-01-29');
	});
});
