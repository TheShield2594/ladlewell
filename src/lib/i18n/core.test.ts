import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalogUrl } from './files';
import { LOCALES, fromAcceptLanguage, translate } from './core';

const dir = join(process.cwd(), 'src/lib/i18n');
const catalogs = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f));
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('translations', () => {
	it.each(catalogs)('%s keeps every placeholder', (f) => {
		const cat: Record<string, string> = JSON.parse(readFileSync(join(dir, f), 'utf8'));
		const bad = Object.entries(cat).filter(([k, v]) => typeof v !== 'string' || placeholders(k) !== placeholders(v)).map(([k]) => k);
		expect(bad).toEqual([]);
	});

	it('falls back to English and fills placeholders', () => {
		expect(translate('xx', 'Hello {name}', { name: 'Sam' })).toBe('Hello Sam');
		expect(translate(null, '{n} left', { n: 0 })).toBe('0 left');
	});

	it('picks a language from Accept-Language', () => {
		expect(fromAcceptLanguage('pt-BR,pt;q=0.9,en;q=0.8')).toBe('pt');
		expect(fromAcceptLanguage('ja,zh;q=0.5')).toBe('ja');
		expect(fromAcceptLanguage('nn-NO,en;q=0.5')).toBe('nb');
		expect(fromAcceptLanguage('ko,th;q=0.5')).toBe('en');
		expect(fromAcceptLanguage(null)).toBe('en');
	});

	it('has a file for every language but English, whose text is the key', () => {
		for (const { code } of LOCALES) expect(!!catalogUrl(code)).toBe(code !== 'en');
		expect([catalogUrl('xx'), catalogUrl(null)]).toEqual([null, null]);
		expect(translate('de', 'Weeknight dinners')).toBe('Schnelle Feierabendküche');
	});
});
