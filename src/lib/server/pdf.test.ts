import { describe, expect, it } from 'vitest';
import { pdfTranslator } from './pdf';
import { translate } from '$lib/i18n/core';

describe('PDF labels', () => {
	it('keep languages the PDF fonts can show and use English for the rest', () => {
		expect(pdfTranslator('de')('Ingredients')).toBe(translate('de', 'Ingredients'));
		expect(pdfTranslator('uk')('Ingredients')).toBe('Ingredients');
		expect(pdfTranslator('ja')('Ingredients')).toBe('Ingredients');
		expect(pdfTranslator(null)('Ingredients')).toBe('Ingredients');
	});
});
