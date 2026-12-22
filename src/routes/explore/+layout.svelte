<script lang="ts">
	import { page } from '$app/state';
	import Logo from '$lib/components/Logo.svelte';
	import { t } from '$lib/i18n';
	let { data, children } = $props();
</script>

<div class="explore">
	<header class="top">
		<a href="/explore" class="home" aria-label={t('Explore {site}', { site: data.siteName })}><Logo size={26} /></a>
		<nav class="row small" aria-label={t('Explore')}>
			<a href="/explore" class:on={page.url.pathname === '/explore'} aria-current={page.url.pathname === '/explore' ? 'page' : undefined}>{t('Recipes')}</a>
			<a href="/explore/cookbooks" class:on={page.url.pathname.startsWith('/explore/cookbooks')} aria-current={page.url.pathname.startsWith('/explore/cookbooks') ? 'page' : undefined}>{t('Cookbooks')}</a>
			{#if data.user}<a class="btn sm" href="/">{t('Open your recipes')}</a>{:else}<a class="btn sm" href="/login">{t('Sign in')}</a>{/if}
		</nav>
	</header>
	{@render children()}
	<footer class="muted small foot">{t('Recipes shared publicly from {site}.', { site: data.siteName })}</footer>
</div>

<style>
	.explore { min-height: 100dvh; display: grid; grid-template-rows: auto 1fr auto; }
	.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px clamp(16px, 4vw, 40px); border-bottom: 1px solid var(--line); flex-wrap: wrap; }
	.home { display: flex; text-decoration: none; }
	nav a:not(.btn) { text-decoration: none; color: var(--muted); padding: 6px 4px; }
	nav a.on { color: var(--text); border-bottom: 2px solid var(--ember); }
	.foot { text-align: center; padding: 24px; }
</style>
