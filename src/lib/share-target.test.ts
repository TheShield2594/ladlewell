import { describe, expect, it } from 'vitest';
import { sharedImport } from './share-target';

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
