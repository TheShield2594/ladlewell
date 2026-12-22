import { beforeEach, describe, expect, it, vi } from 'vitest';

let at = 0;
const back = vi.fn();
const click = (over = {}) => ({ metaKey: false, ctrlKey: false, shiftKey: false, button: 0, preventDefault: vi.fn(), ...over }) as unknown as MouseEvent & { preventDefault: ReturnType<typeof vi.fn> };

/** Visits each path as a new history entry, on a freshly loaded module. */
async function visit(...paths: string[]) {
	vi.resetModules();
	const store = new Map<string, string>();
	vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
	vi.stubGlobal('history', { get state() { return { 'sveltekit:history': at }; }, back });
	const mod = await import('./back');
	const go = (i: number, path: string) => { at = i; vi.stubGlobal('location', { pathname: path }); mod.recordVisit(path); };
	paths.forEach((p, i) => go(i + 1, p));
	return { ...mod, go };
}

describe('goBack', () => {
	beforeEach(() => back.mockClear());

	it('returns to the page you came from', async () => {
		const { goBack } = await visit('/', '/r/soup');
		const e = click();
		goBack(e);
		expect(back).toHaveBeenCalledOnce();
		expect(e.preventDefault).toHaveBeenCalled();
	});

	it('follows its link when the app opened on this page', async () => {
		const { goBack } = await visit('/r/soup');
		const e = click();
		goBack(e);
		expect(back).not.toHaveBeenCalled();
		expect(e.preventDefault).not.toHaveBeenCalled();
	});

	it.each(['/r/soup/edit', '/r/soup/cook', '/r/new'])('does not reopen %s', async (task) => {
		const { goBack } = await visit('/', task, '/r/soup');
		goBack(click());
		expect(back).not.toHaveBeenCalled();
	});

	it('leaves a click for a new tab to the browser', async () => {
		const { goBack } = await visit('/', '/r/soup');
		goBack(click({ metaKey: true }));
		expect(back).not.toHaveBeenCalled();
	});

	it('forgets what was ahead after a new turn from the middle', async () => {
		const { goBack, go } = await visit('/', '/plan', '/r/soup');
		go(1, '/');
		go(2, '/r/cake/edit');
		go(3, '/r/cake');
		goBack(click());
		expect(back).not.toHaveBeenCalled();
	});
});
