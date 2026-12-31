import { afterEach, expect, it, vi } from 'vitest';

vi.mock('$lib/i18n', () => ({ t: (key: string) => key }));
import { forgetPerson } from './pwa.svelte';

afterEach(() => vi.unstubAllGlobals());

it('signing out takes someone’s timers and sent changes along, not what still has to be sent', () => {
	const keep = ['ladlewell:queue:list:ann', 'theme'];
	const store: Record<string, string> = Object.fromEntries([...keep, 'ladlewell:timers:ann:pie', 'ladlewell:sent:list:ann', 'ladlewell:timers:bea:tart'].map((k) => [k, '1']));
	Object.defineProperty(store, 'removeItem', { value: (k: string) => delete store[k] });
	vi.stubGlobal('localStorage', store);
	forgetPerson('bea');
	expect(Object.keys(store)).toEqual([...keep, 'ladlewell:timers:bea:tart']);
	forgetPerson();
	expect(Object.keys(store)).toEqual(keep);
});
