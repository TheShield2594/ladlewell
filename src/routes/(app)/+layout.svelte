<script lang="ts">
	import { t } from '$lib/i18n';
	import { page, updated } from '$app/state';
	import { beforeNavigate, goto } from '$app/navigation';
	import { pwa } from '$lib/pwa.svelte';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Search from '$lib/components/Search.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { onMount } from 'svelte';

	let { data, children } = $props();
	let searchOpen = $state(false);
	let theme = $state(data.theme);

	const nav = $derived([
		{ href: '/', label: t('Recipes'), icon: 'book' },
		{ href: '/plan', label: t('Plan'), icon: 'calendar' },
		{ href: '/lists', label: t('Shopping'), icon: 'cart' },
		{ href: '/pantry', label: t('Pantry'), icon: 'jar' }
	]);
	const themeLabel = (k: string) => ({ auto: t('auto'), dark: t('dark'), light: t('light') })[k] ?? k;
	const active = (href: string) => (href === '/' ? page.url.pathname === '/' || page.url.pathname.startsWith('/r/') : page.url.pathname.startsWith(href));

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
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});
	function cycleTheme() {
		theme = theme === 'auto' ? 'dark' : theme === 'dark' ? 'light' : 'auto';
		document.cookie = `theme=${theme}; path=/; max-age=31536000; samesite=lax`;
		applyTheme(theme);
	}
	onMount(() => {
		applyTheme(theme);
		const onKey = (e: KeyboardEvent) => {
			const typing = (e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable]');
			if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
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
		<a href="/" class="brand" aria-label={t('Ladlewell home')}><Logo size={30} /></a>
		<button class="search-btn" onclick={() => (searchOpen = true)}>
			<Icon name="search" size={17} /> <span>{t('Search')}</span> <kbd>⌘K</kbd>
		</button>
		<nav class="nav">
			{#each nav as n}
				<a href={n.href} class:on={active(n.href)} aria-current={active(n.href) ? 'page' : undefined}><Icon name={n.icon} /> {n.label}</a>
			{/each}
		</nav>
		<a href="/r/new" class="btn solid new"><Icon name="plus" size={18} /> {t('New recipe')}</a>
		<div class="books">
			<a class="eyebrow books-head" href="/cookbooks" class:on={page.url.pathname === '/cookbooks'}>{t('Cookbooks')}</a>
			{#each data.cookbooks as c (c.slug)}
				<a href="/cookbooks/{c.slug}" class:on={page.url.pathname === `/cookbooks/${c.slug}`}>{c.name}</a>
			{:else}
				<a href="/cookbooks/new" class="muted">{t('+ Make one')}</a>
			{/each}
		</div>
		<div class="grow"></div>
		<nav class="nav quiet">
			<a href="/timeline" class:on={page.url.pathname.startsWith('/timeline')}><Icon name="clock" /> {t('Timeline')}</a>
			<a href="/organize" class:on={page.url.pathname.startsWith('/organize')}><Icon name="filter" /> {t('Organize')}</a>
			<a href="/import" class:on={page.url.pathname.startsWith('/import')}><Icon name="upload" /> {t('Import')}</a>
			<a href="/settings" class:on={page.url.pathname.startsWith('/settings')}><Icon name="settings" /> {t('Settings')}</a>
			{#if data.trashCount || page.url.pathname === '/trash'}
				<a href="/trash" class:on={page.url.pathname === '/trash'}><Icon name="trash" /> {t('Trash')} <span class="muted small">{data.trashCount || ''}</span></a>
			{/if}
		</nav>
		<div class="me">
			<a href="/settings" aria-label={t('Settings')}><Avatar name={data.user?.name} image={data.user?.avatar} size={32} /></a>
			<span class="who">{data.user?.name}</span>
			<button class="icon-btn" onclick={cycleTheme} title={t('Theme: {theme}', { theme: themeLabel(theme) })} aria-label={t('Switch theme (now {theme})', { theme: themeLabel(theme) })}><Icon name={theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'sparkle'} size={18} /></button>
		</div>
	</aside>

	<header class="top">
		<a href="/" aria-label={t('Ladlewell home')}><Logo size={26} /></a>
		<div class="row" style="gap:2px">
			<button class="icon-btn" onclick={() => (searchOpen = true)} aria-label={t('Search')}><Icon name="search" /></button>
			<a class="icon-btn" href="/cookbooks" aria-label={t('Cookbooks')}><Icon name="journal" /></a>
			<a class="icon-btn" href="/timeline" aria-label={t('Timeline')}><Icon name="clock" /></a>
			<a class="icon-btn" href="/import" aria-label={t('Import')}><Icon name="upload" /></a>
			<a class="icon-btn" href="/settings" aria-label={t('Settings')}><Icon name="settings" /></a>
		</div>
	</header>

	<main class="main">
		{#if !pwa.online && !page.url.pathname.startsWith('/lists/')}
			<p class="offline small" role="status"><Icon name="cloud-off" size={15} /> {t('You’re offline. Recipes you’ve opened on this device still work.')}</p>
		{/if}
		{@render children()}
	</main>

	<nav class="tabs" aria-label={t('Main')}>
		{#each nav.slice(0, 2) as n}
			<a href={n.href} class:on={active(n.href)}><Icon name={n.icon} /><span>{n.label}</span></a>
		{/each}
		<a href="/r/new" class="plus" aria-label={t('New recipe')}><Icon name="plus" size={24} /></a>
		{#each nav.slice(2) as n}
			<a href={n.href} class:on={active(n.href)}><Icon name={n.icon} /><span>{n.label}</span></a>
		{/each}
	</nav>
</div>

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
		border: 1px solid var(--line); background: var(--surface); color: var(--muted); cursor: pointer; text-align: left;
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

	@media (max-width: 900px) {
		.side { display: none; }
		.main { margin-left: 0; }
		.offline { top: calc(env(safe-area-inset-top) + 58px); }
		.top {
			display: flex; position: sticky; top: 0; z-index: 20; align-items: center; justify-content: space-between;
			padding: calc(env(safe-area-inset-top) + 8px) 12px 8px 16px;
			background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: blur(14px) saturate(1.3);
		}
		.top a { text-decoration: none; }
		.tabs {
			display: grid; grid-template-columns: repeat(5, 1fr); position: fixed; z-index: 20; left: 12px; right: 12px;
			bottom: calc(env(safe-area-inset-bottom) + 10px); height: 64px; padding: 6px; border-radius: 22px;
			background: color-mix(in srgb, var(--surface) 88%, transparent); backdrop-filter: blur(16px) saturate(1.4);
			box-shadow: var(--shadow); border: 1px solid var(--line);
		}
		.tabs a { display: grid; place-items: center; gap: 0; text-decoration: none; font-size: 11px; color: var(--muted); border-radius: 16px; padding-top: 4px; }
		.tabs a span { margin-top: -4px; }
		.tabs a.on { color: var(--text); }
		.tabs a.on span { font-weight: 600; }
		.tabs .plus { background: var(--text); color: var(--surface); margin: 2px 8px; border-radius: 16px; padding: 0; }
	}
</style>
