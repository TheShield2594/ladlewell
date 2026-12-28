<script lang="ts">
	import { stayed } from '$lib/leave';
	import { t } from '$lib/i18n';
	import { navigating, page, updated } from '$app/state';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { pwa } from '$lib/pwa.svelte';
	import { formAlert } from '$lib/enhance.svelte';
	import { sendQueues } from '$lib/offline-queue';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Search from '$lib/components/Search.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { overlay } from '$lib/overlay';
	import { goBack } from '$lib/back';
	import { onMount } from 'svelte';

	let { data, children } = $props();
	let searchOpen = $state(false);
	let menuOpen = $state(false);
	let theme = $state(data.theme);

	const nav = $derived([
		{ href: '/', label: t('Recipes'), icon: 'book' },
		{ href: '/plan', label: t('Plan'), icon: 'calendar' },
		{ href: '/lists', label: t('Shopping'), icon: 'cart' },
		{ href: '/pantry', label: t('Pantry'), icon: 'jar' }
	]);
	/** What the sidebar holds below the main four, for the phone's menu. */
	const rest = $derived([
		{ href: '/cookbooks', label: t('Cookbooks'), icon: 'journal' },
		{ href: '/timeline', label: t('Timeline'), icon: 'clock' },
		{ href: '/organize', label: t('Organize'), icon: 'filter' },
		{ href: '/import', label: t('Import'), icon: 'upload' },
		{ href: '/trash', label: t('Trash'), icon: 'trash', count: data.trashCount },
		{ href: '/settings', label: t('Settings'), icon: 'settings' }
	]);
	/** A recipe and a shopping list draw their own top bar, with their own actions in it. */
	const ownBar = $derived(page.route.id === '/(app)/r/[slug]' || page.route.id === '/(app)/lists/[id]');
	/** The page above this one, for the phone's back button; the four tabs have none. */
	const parent = $derived.by(() => {
		const p = page.url.pathname;
		if (nav.some((n) => n.href === p)) return null;
		if (page.params.slug && p.startsWith('/r/')) return `/r/${page.params.slug}`;
		const up = p.slice(0, p.lastIndexOf('/'));
		return ['/cookbooks', '/import', '/r/new'].includes(up) ? up : '/';
	});
	// Installed, there's no browser spinner: a slow page shows a line filling across the top instead.
	let slow = $state(false);
	$effect(() => {
		if (!navigating.to) { slow = false; return; }
		const timer = setTimeout(() => (slow = true), 180);
		return () => clearTimeout(timer);
	});
	// Swiping back on an iPhone changes the page under whatever is open over it. A filter settling into the
	// address of the same page is no reason to close a search someone has started typing in.
	afterNavigate(({ from, to, type }) => {
		menuOpen = false;
		if (type === 'popstate' || from?.url.pathname !== to?.url.pathname) searchOpen = false;
	});
	const themeLabel = (k: string) => ({ auto: t('auto'), dark: t('dark'), light: t('light') })[k] ?? k;
	const active = (href: string) => (href === '/' ? page.url.pathname === '/' || page.url.pathname.startsWith('/r/') : page.url.pathname.startsWith(href));
	/** Cookbooks are recipes too; writing a new one belongs to the plus button. */
	const tabOn = (href: string) => (href === '/' ? (active('/') || page.url.pathname.startsWith('/cookbooks')) && !page.url.pathname.startsWith('/r/new') : active(href));

	function applyTheme(mode: string) {
		const dark = mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';
		// The phone's status bar and the app window's title bar follow the chosen theme, not only the system's.
		for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
			const darkBar = mode === 'auto' ? m.media.includes('dark') : dark;
			m.content = darkBar ? '#171311' : '#F5E2D4';
		}
	}
	// After a new version is deployed, the next move between pages loads it whole, so old and new code never mix.
	beforeNavigate((nav) => {
		if (updated.current && !nav.willUnload && nav.to?.url) queueMicrotask(() => { if (!stayed.has(nav)) location.href = nav.to!.url!.href; });
	});
	const themeIcon = $derived(theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'sparkle');
	function cycleTheme() {
		theme = theme === 'auto' ? 'dark' : theme === 'dark' ? 'light' : 'auto';
		document.cookie = `theme=${theme}; path=/; max-age=31536000; samesite=lax`;
		applyTheme(theme);
	}
	// Shopping list changes made without a connection go out from any page, not just the list's own.
	const sender = $derived(data.user?.id);
	$effect(() => {
		if (!sender) return;
		const user = sender;
		const send = () => void sendQueues(user, { onRefused: () => formAlert.say(t('Some changes to a shopping list couldn’t be saved. It may have been deleted.')), onGone: () => formAlert.say(t('That can’t be undone any more.')) }).catch(() => {});
		send();
		addEventListener('online', send);
		// A phone says it's online before it is, and a weak signal never says so at all.
		const timer = setInterval(send, 15_000);
		return () => { removeEventListener('online', send); clearInterval(timer); };
	});
	onMount(() => {
		applyTheme(theme);
		const onKey = (e: KeyboardEvent) => {
			// Always with a modifier: a bare letter or "/" goes off by itself for people who dictate (WCAG 2.1.4).
			if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				searchOpen = true;
			}
		};
		addEventListener('keydown', onKey);
		return () => removeEventListener('keydown', onKey);
	});
</script>

<div class="shell">
	<aside class="side">
		<a href="/" class="brand" aria-label={t('{site} home', { site: page.data.siteName })}><Logo size={30} /></a>
		<button class="search-btn" onclick={() => (searchOpen = true)}>
			<Icon name="search" size={17} /> <span>{t('Search')}</span> <kbd>⌘K</kbd>
		</button>
		<nav class="nav" aria-label={t('Main')}>
			{#each nav as n}
				<a href={n.href} class:on={active(n.href)} aria-current={active(n.href) ? 'page' : undefined}><Icon name={n.icon} /> {n.label}</a>
			{/each}
		</nav>
		<a href="/r/new" class="btn solid new"><Icon name="plus" size={18} /> {t('New recipe')}</a>
		<div class="books">
			<a class="eyebrow books-head" href="/cookbooks" class:on={page.url.pathname === '/cookbooks'} aria-current={page.url.pathname === '/cookbooks' ? 'page' : undefined}>{t('Cookbooks')}</a>
			{#each data.cookbooks as c (c.slug)}
				<a href="/cookbooks/{c.slug}" class:on={page.url.pathname === `/cookbooks/${c.slug}`} aria-current={page.url.pathname === `/cookbooks/${c.slug}` ? 'page' : undefined}>{c.name}</a>
			{:else}
				<a href="/cookbooks/new" class="muted">{t('+ Make one')}</a>
			{/each}
		</div>
		<div class="grow"></div>
		<nav class="nav quiet" aria-label={t('More')}>
			<a href="/timeline" class:on={page.url.pathname.startsWith('/timeline')} aria-current={page.url.pathname.startsWith('/timeline') ? 'page' : undefined}><Icon name="clock" /> {t('Timeline')}</a>
			<a href="/organize" class:on={page.url.pathname.startsWith('/organize')} aria-current={page.url.pathname.startsWith('/organize') ? 'page' : undefined}><Icon name="filter" /> {t('Organize')}</a>
			<a href="/import" class:on={page.url.pathname.startsWith('/import')} aria-current={page.url.pathname.startsWith('/import') ? 'page' : undefined}><Icon name="upload" /> {t('Import')}</a>
			<a href="/settings" class:on={page.url.pathname.startsWith('/settings')} aria-current={page.url.pathname.startsWith('/settings') ? 'page' : undefined}><Icon name="settings" /> {t('Settings')}</a>
			{#if data.trashCount || page.url.pathname === '/trash'}
				<a href="/trash" class:on={page.url.pathname === '/trash'} aria-current={page.url.pathname === '/trash' ? 'page' : undefined}><Icon name="trash" /> {t('Trash')} <span class="muted small">{data.trashCount || ''}</span></a>
			{/if}
		</nav>
		<div class="me">
			<a href="/settings" aria-label={t('Settings')}><Avatar name={data.user?.name} image={data.user?.avatar} size={32} /></a>
			<span class="who">{data.user?.name}</span>
			<button class="icon-btn" onclick={cycleTheme} title={t('Theme: {theme}', { theme: themeLabel(theme) })} aria-label={t('Switch theme (now {theme})', { theme: themeLabel(theme) })}><Icon name={themeIcon} size={18} /></button>
		</div>
	</aside>

	{#if slow}<div class="loading" role="progressbar" aria-label={t('Loading…')}></div>{/if}

	{#if !ownBar}
		<header class="top appbar">
			{#if parent}
				<a class="icon-btn" href={parent} onclick={goBack} aria-label={t('Back')}><Icon name="back" size={24} /></a>
			{:else}
				<a href="/" class="home" aria-label={t('{site} home', { site: page.data.siteName })}><Logo size={26} /></a>
			{/if}
			<div class="row" style="gap:0">
				<button class="icon-btn" onclick={() => (searchOpen = true)} aria-label={t('Search')}><Icon name="search" size={22} /></button>
				<button class="icon-btn" onclick={() => (menuOpen = true)} aria-label={t('More')} aria-haspopup="dialog" aria-expanded={menuOpen}><Icon name="menu" size={22} /></button>
			</div>
		</header>
	{/if}

	<main id="main" class="main">
		{#if !pwa.online && !page.url.pathname.startsWith('/lists/')}
			<p class="offline small" role="status"><Icon name="cloud-off" size={15} /> {t('You’re offline. Recipes you’ve opened on this device still work.')}</p>
		{/if}
		{@render children()}
	</main>

	<nav class="tabs" aria-label={t('Main')}>
		{#each nav.slice(0, 2) as n}
			<a href={n.href} class:on={tabOn(n.href)} aria-current={tabOn(n.href) ? 'page' : undefined}><Icon name={n.icon} /><span>{n.label}</span></a>
		{/each}
		<a href="/r/new" class="plus" aria-label={t('New recipe')} aria-current={page.url.pathname === '/r/new' ? 'page' : undefined}><Icon name="plus" size={24} /></a>
		{#each nav.slice(2) as n}
			<a href={n.href} class:on={tabOn(n.href)} aria-current={tabOn(n.href) ? 'page' : undefined}><Icon name={n.icon} /><span>{n.label}</span></a>
		{/each}
	</nav>
</div>

{#if menuOpen}
	<div class="sheet-veil" onclick={() => (menuOpen = false)} role="presentation"></div>
	<div class="phone-sheet menu" role="dialog" aria-modal="true" aria-label={t('More')} use:overlay={{ onclose: () => (menuOpen = false), swipe: true }}>
		<a class="you" href="/settings">
			<Avatar name={data.user?.name} image={data.user?.avatar} size={40} />
			<span class="serif">{data.user?.name}</span>
		</a>
		<nav aria-label={t('More')}>
			{#each rest as n (n.href)}
				<a href={n.href} aria-current={page.url.pathname.startsWith(n.href) ? 'page' : undefined}><Icon name={n.icon} /> <span>{n.label}</span>{#if n.count}<span class="muted small">{n.count}</span>{/if}</a>
			{/each}
		</nav>
		<div class="prefs">
			<button onclick={cycleTheme}><Icon name={themeIcon} /> <span>{t('Theme: {theme}', { theme: themeLabel(theme) })}</span></button>
			{#if pwa.canInstall && !pwa.installed}<button onclick={() => { menuOpen = false; void pwa.install(); }}><Icon name="phone" /> <span>{t('Install app')}</span></button>{/if}
		</div>
	</div>
{/if}

{#if searchOpen}
	<Search onclose={() => (searchOpen = false)} onpick={(slug) => { searchOpen = false; goto(`/r/${slug}`); }} />
{/if}

<style>
	.shell { min-height: 100dvh; }
	.side {
		position: fixed; inset: 0 auto 0 0; width: 248px; padding: 22px 16px 16px;
		display: flex; flex-direction: column; gap: 14px; border-right: 1px solid var(--line);
		background: color-mix(in srgb, var(--surface) 55%, var(--bg));
	}
	.brand { text-decoration: none; padding: 2px 8px 10px; }
	.search-btn {
		display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px; border-radius: 10px;
		border: 1px solid var(--field); background: var(--surface); color: var(--muted); cursor: pointer; text-align: left;
	}
	.search-btn span { flex: 1; }
	kbd { font: 11px var(--sans); border: 1px solid var(--line); border-radius: 5px; padding: 1px 5px; }
	.nav { display: grid; gap: 2px; }
	.nav a {
		display: flex; align-items: center; gap: 12px; padding: 9px 12px; border-radius: 10px;
		text-decoration: none; font-family: var(--serif); font-size: 17px; color: var(--ink-2);
	}
	.nav a:hover { background: color-mix(in srgb, var(--text) 5%, transparent); }
	.nav a.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow); }
	.nav.quiet a { font-size: 15px; font-family: var(--sans); color: var(--muted); }
	.new { margin-top: 6px; }
	.grow { flex: 1; }
	.books { display: grid; gap: 1px; overflow-y: auto; min-height: 0; max-height: 34vh; padding: 0 4px; }
	.books a { padding: 6px 8px; border-radius: 8px; text-decoration: none; font-size: 14px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.books a:hover { background: color-mix(in srgb, var(--text) 5%, transparent); }
	.books a.on { color: var(--text); background: var(--surface); }
	.books .books-head { font-size: 11px; color: var(--muted); padding-top: 8px; }
	.me { display: flex; align-items: center; gap: 10px; padding: 10px 6px 0; border-top: 1px solid var(--line); }
	.who { flex: 1; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.main { margin-left: 248px; }
	.offline {
		position: sticky; top: 12px; z-index: 15; width: fit-content; max-width: calc(100% - 24px); margin: 12px auto 0;
		display: flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 999px;
		background: var(--text); color: var(--surface); box-shadow: var(--shadow);
	}
	.top, .tabs { display: none; }
	.loading { position: fixed; z-index: 60; inset: 0 0 auto; height: 3px; transform-origin: left; background: var(--ember); animation: load 8s cubic-bezier(0.1, 0.6, 0.2, 1) forwards; }
	@keyframes load { from { transform: scaleX(0.04); } to { transform: scaleX(0.94); } }
	.menu { display: grid; gap: 6px; }
	.menu a, .menu button { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 48px; padding: 0 12px; border: 0; border-radius: 10px; background: none; color: inherit; font-family: var(--serif); font-size: 18px; text-align: left; text-decoration: none; cursor: pointer; }
	.menu a > span, .menu button > span { flex: 1; min-width: 0; }
	.menu a > .small { flex: none; font-family: var(--sans); }
	.menu a:active, .menu button:active, .menu a[aria-current] { background: color-mix(in srgb, var(--text) 6%, transparent); }
	.menu .you { padding-block: 8px; font-size: 20px; }
	.menu .prefs { border-top: 1px solid var(--line); padding-top: 6px; }
	.menu .prefs button { font-family: var(--sans); font-size: 15px; color: var(--muted); }

	@media (max-width: 900px) {
		.side { display: none; }
		.main { margin-left: 0; }
		.offline { top: calc(var(--safe-t) + 58px); }
		.loading { top: var(--safe-t); }
		.top { display: flex; }
		.home { display: grid; align-items: center; min-height: 44px; padding: 0 10px; text-decoration: none; }
		.tabs {
			display: grid; grid-template-columns: repeat(5, 1fr); position: fixed; z-index: 20;
			left: max(12px, env(safe-area-inset-left)); right: max(12px, env(safe-area-inset-right));
			max-width: 520px; margin-inline: auto;
			bottom: var(--tabs-gap); height: var(--tabs-h); padding: 6px; border-radius: 22px;
			background: color-mix(in srgb, var(--surface) 94%, transparent); -webkit-backdrop-filter: blur(16px) saturate(1.4); backdrop-filter: blur(16px) saturate(1.4);
			box-shadow: var(--shadow); border: 1px solid var(--line);
		}
		/* The page fades out behind the bar instead of showing in slices around it. */
		.shell::after {
			content: ''; position: fixed; z-index: 19; inset: auto 0 0; height: calc(var(--tabs-gap) + var(--tabs-h) + 16px); pointer-events: none;
			background: linear-gradient(transparent, var(--bg) 78%);
		}
		.tabs a { display: grid; place-items: center; align-content: center; gap: 3px; text-decoration: none; font-size: 11px; line-height: 1.2; color: var(--muted); border-radius: 16px; transition: background 0.2s var(--ease), color 0.2s; }
		.tabs a > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.tabs a.on { color: var(--text); font-weight: 600; background: color-mix(in srgb, var(--text) 7%, transparent); }
		.tabs a:active { background: color-mix(in srgb, var(--text) 11%, transparent); }
		.tabs .plus { background: var(--text); color: var(--surface); margin: 0 7px; }
		.tabs .plus:active { background: color-mix(in srgb, var(--text) 84%, var(--ember)); }
		/* While a form's own bar is at the bottom of the screen (saving a recipe, changing many at once), it takes the tabs' place. */
		.shell:has(:global(.savebar:not([hidden] *)), :global(.bulkbar)) .tabs, .shell:has(:global(.savebar:not([hidden] *)), :global(.bulkbar))::after { display: none; }
	}
	/* Phones held sideways: height is what's short, so the tabs sit side by side with their icons. */
	@media (max-width: 960px) and (max-height: 480px) and (orientation: landscape) {
		.shell { --tabs-h: 48px; --tabs-gap: 8px; }
		.tabs a:not(.plus) { grid-auto-flow: column; justify-content: center; gap: 7px; }
	}
	/* Paper: just the page, without the ways to other pages. */
	@media print {
		.side, .top, .tabs, .loading, .offline, .shell::after { display: none !important; }
		.shell { min-height: 0; }
		.main { margin: 0; }
	}
</style>
