import { describe, expect, it } from 'vitest';
import { pdfLeavesOut, pdfText, pdfTranslator, recipePdf, recipePdfLeavesOut } from './pdf';
import { pdfToText } from './pdf-text';
import { translate } from '$lib/i18n/core';
import type { Recipe } from '$lib/types';

const recipe = (r: Partial<Recipe>) => ({ description: '', servings: 4, ingredients: [], steps: [], notes: [], tags: [], categories: [], tools: [], settings: {}, extras: {}, ...r }) as unknown as Recipe;

describe('PDF labels', () => {
	it('keep languages the PDF fonts can show and use English for the rest', () => {
		for (const l of ['de', 'pl', 'uk']) expect(pdfTranslator(l)('Ingredients')).toBe(translate(l, 'Ingredients'));
		expect(pdfTranslator('ja')('Ingredients')).toBe('Ingredients');
		expect(pdfTranslator(null)('Ingredients')).toBe('Ingredients');
	});
});

describe('PDF text', () => {
	it('keeps every alphabet the fonts have and spells out symbols', () => {
		expect(pdfText('Żółty łosoś, борщ, φέτα')).toBe('Żółty łosoś, борщ, φέτα');
		expect(pdfText('1⅓ cups ﬁne 🍕')).toBe('1 1/3 cups fine ');
	});

	it('says when letters would be missing', () => {
		expect(pdfLeavesOut('Борщ', 'Pizza 🍕 ½', null)).toBe(false);
		expect(pdfLeavesOut('味噌汁')).toBe(true);
		expect(recipePdfLeavesOut(recipe({ name: 'Miso', steps: [{ text: '味噌を溶く' }] }))).toBe(true);
		expect(recipePdfLeavesOut(recipe({ name: 'Борщ', steps: [{ text: 'Варити.' }] }))).toBe(false);
	});

	it('puts a Ukrainian and a Polish recipe on the page whole', async () => {
		const r = recipe({ name: 'Борщ', description: 'Наваристий', tags: ['суп'], ingredients: [{ quantity: 200, unit: 'г', food: 'буряк', substitutes: ['łosoś'] }], steps: [{ section: 'Основа', text: 'Варити годину.' }], notes: [{ title: 'Порада', text: 'Ґречно' }], extras: { Ключ: 'Їжа' } });
		const text = await pdfToText(await recipePdf(r, { site: 'Кухня', locale: 'uk' }));
		for (const s of ['Борщ', 'Наваристий', 'суп', '200 г', 'буряк', 'łosoś', 'ОСНОВА', 'Варити годину.', 'Порада', 'Ґречно', 'Їжа', 'Кухня']) expect(text.toLowerCase()).toContain(s.toLowerCase());
	});
});
