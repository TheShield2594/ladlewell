import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
export default {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({ out: 'build' }),
		// The offline page is one saved copy shown at whatever address was asked for, so its links to scripts and
		// styles can't be relative to the address it was rendered at.
		paths: { relative: false },
		csrf: { trustedOrigins: [] },
		// An installed app can stay open for days: look for a new deploy now and then, so the next
		// page change loads it (see the (app) layout's beforeNavigate).
		version: { pollInterval: 15 * 60_000 }
	}
};
