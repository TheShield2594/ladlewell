import { describe, expect, it, vi } from 'vitest';

// The page's language comes from the page, and there is none here.
vi.mock('$lib/i18n', () => ({ t: (key: string) => key }));
import { failure } from './enhance.svelte';

const generic = 'That didn’t go through. Check your connection and try again; what you entered is still here.';
describe('what a form that failed says', () => {
	it('no answer, or a proxy’s page in place of one', () => expect(failure({ error: new TypeError('Failed to fetch') })).toBe(generic));
	it('a crash', () => expect(failure({ status: 500, error: { message: 'Internal Error' } })).toBe(generic));
	it('the server’s own reason', () => expect(failure({ status: 404, error: { message: 'Recipe not found' } })).toBe('Recipe not found'));
});
