import { iconLinks } from '$lib/server/brand';
import { siteSettings } from '$lib/server/settings';
import { translate } from '$lib/i18n/core';

/**
 * The web app manifest. Browsers fetch it without cookies, so its words follow the browser's language
 * (Accept-Language), which hooks.server.ts has already put in locals.locale.
 */
export const GET = ({ locals }) => {
	const lang = locals.locale;
	const name = siteSettings().name;
	const i = iconLinks();
	const shortcutIcon = [{ src: i.i192, sizes: '192x192', type: 'image/png' }];
	return new Response(
		JSON.stringify({
			name,
			short_name: name.length > 12 ? name.split(/\s+/)[0].slice(0, 12) : name,
			description: translate(lang, 'Recipes, meal plans and shopping lists.'),
			lang,
			dir: 'ltr',
			id: '/',
			start_url: '/',
			scope: '/',
			display: 'standalone',
			orientation: 'any',
			// The page's own colour, so the launch screen doesn't flash into another one.
			background_color: '#F5E2D4',
			theme_color: '#F5E2D4',
			categories: ['food', 'lifestyle', 'productivity'],
			// Opening a shortcut or sharing to the app reuses its open window instead of stacking new ones.
			launch_handler: { client_mode: ['navigate-existing', 'auto'] },
			icons: [
				{ src: i.i192, sizes: '192x192', type: 'image/png', purpose: 'any' },
				{ src: i.i512, sizes: '512x512', type: 'image/png', purpose: 'any' },
				{ src: i.maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
				...(i.logo ? [] : [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }])
			],
			// Shown in the richer install dialog on Android and desktop Chrome/Edge.
			screenshots: [
				{ src: '/welcome/shot-cook-phone.webp', sizes: '420x909', type: 'image/webp', form_factor: 'narrow', label: translate(lang, 'Cook mode') },
				{ src: '/welcome/shot-home.webp', sizes: '1200x1125', type: 'image/webp', form_factor: 'wide', label: translate(lang, 'Recipes') },
				{ src: '/welcome/shot-import.webp', sizes: '1200x794', type: 'image/webp', form_factor: 'wide', label: translate(lang, 'Import') }
			],
			// Shows Ladlewell in the phone's Share menu (Android, and desktop Chrome/Edge for installed apps).
			// GET keeps it simple: /r/new reads the link from whichever field the sharing app filled.
			share_target: { action: '/r/new', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
			shortcuts: [
				{ name: translate(lang, 'Meal plan'), short_name: translate(lang, 'Plan'), url: '/plan', icons: shortcutIcon },
				{ name: translate(lang, 'Shopping list'), short_name: translate(lang, 'Shopping'), url: '/lists', icons: shortcutIcon },
				{ name: translate(lang, 'Add a recipe'), short_name: translate(lang, 'New recipe'), url: '/r/new', icons: shortcutIcon }
			]
		}),
		{ headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-cache', vary: 'accept-language' } }
	);
};
