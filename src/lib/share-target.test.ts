import { describe, expect, it } from 'vitest';
import { sharedImport, trimLink } from './share-target';

describe('trimLink', () => {
	it('takes its time once, however many brackets there are', () => {
		const start = Date.now();
		expect(trimLink(`https://x.test/${')'.repeat(200_000)}`)).toBe('https://x.test/');
		expect(trimLink(`https://x.test/${'('.repeat(100_000)}${')'.repeat(100_001)}.`)).toHaveLength(15 + 200_000);
		expect(Date.now() - start).toBeLessThan(1000);
	});
});

describe('sharedImport', () => {
	it('takes the url field when the app fills it', () => {
		expect(sharedImport({ url: 'https://example.com/lasagne', title: 'Lasagne' })).toEqual({ url: 'https://example.com/lasagne' });
	});

	it('finds the link inside shared text, without the sentence around it', () => {
		expect(sharedImport({ text: 'Try this one! https://example.com/r/scones?ref=app.', title: 'Scones' })).toEqual({ url: 'https://example.com/r/scones?ref=app' });
		expect(sharedImport({ title: 'https://example.com/a' })).toEqual({ url: 'https://example.com/a' });
	});

	it('ignores addresses that are not web links', () => {
		expect(sharedImport({ url: 'javascript:alert(1)', text: 'ftp://x.test/a' })).toEqual({ text: 'ftp://x.test/a' });
	});

	it('treats shared words without a link as a recipe to paste', () => {
		expect(sharedImport({ title: 'Grandma’s scones', text: '350g flour\n85g butter' })).toEqual({ text: 'Grandma’s scones\n\n350g flour\n85g butter' });
	});

	it('is null when nothing was shared', () => {
		expect(sharedImport({})).toBeNull();
		expect(sharedImport({ text: '  ' })).toBeNull();
	});
});

describe('links with brackets', () => {
	it('keeps brackets the link opened and drops the sentence’s', () => {
		expect(sharedImport({ url: 'https://example.com/recipe_(vegan)' })).toEqual({ url: 'https://example.com/recipe_(vegan)' });
		expect(sharedImport({ text: 'Try https://example.com/recipe_(vegan).' })).toEqual({ url: 'https://example.com/recipe_(vegan)' });
		expect(sharedImport({ text: '(see https://example.com/pie)' })).toEqual({ url: 'https://example.com/pie' });
		expect(trimLink('https://x.example/a?b=1!')).toBe('https://x.example/a?b=1');
	});
});
