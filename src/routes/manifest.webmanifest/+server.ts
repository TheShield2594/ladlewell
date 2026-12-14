import { iconLinks } from '$lib/server/brand';
import { siteSettings } from '$lib/server/settings';

export const GET = () => {
	const name = siteSettings().name;
	const i = iconLinks();
	return new Response(
		JSON.stringify({
			name,
			short_name: name.length > 12 ? name.split(/\s+/)[0].slice(0, 12) : name,
			description: 'Recipes, meal plans and shopping lists.',
			id: '/',
			start_url: '/',
			scope: '/',
			display: 'standalone',
			orientation: 'any',
			background_color: '#FFFAEF',
			theme_color: '#F5E2D4',
			icons: [
				{ src: i.i192, sizes: '192x192', type: 'image/png', purpose: 'any' },
				{ src: i.i512, sizes: '512x512', type: 'image/png', purpose: 'any' },
				{ src: i.maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
				...(i.logo ? [] : [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }])
			],
			// Shows Ladlewell in the phone's Share menu (Android, and desktop Chrome/Edge for installed apps).
			// GET keeps it simple: /r/new reads the link from whichever field the sharing app filled.
			share_target: { action: '/r/new', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
			shortcuts: [
				{ name: 'Meal plan', url: '/plan' },
				{ name: 'Shopping list', url: '/lists' },
				{ name: 'Add a recipe', url: '/r/new' }
			]
		}),
		{ headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-cache' } }
	);
};
