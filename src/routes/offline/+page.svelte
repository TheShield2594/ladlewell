<script lang="ts">
	// The service worker keeps a copy of this page and shows it when a page you haven't opened before is
	// asked for with no connection. It lists what this device can still open.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { t } from '$lib/i18n';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { savedRecipes } from '$lib/pwa.svelte';

	let recipes = $state<{ slug: string; name: string }[] | null>(null);
	onMount(() => {
		savedRecipes().then((r) => (recipes = r), () => (recipes = []));
		// Back online: carry on to the page that was asked for.
		const back = () => location.reload();
		addEventListener('online', back);
		return () => removeEventListener('online', back);
	});
</script>

<svelte:head><title>{t('You’re offline')} · {page.data.siteName}</title></svelte:head>

<main id="main" class="offline">
	<div class="panel card stack">
		<div class="brand"><Logo size={40} /></div>
		<div class="center stack">
			<h1 class="title"><Icon name="cloud-off" size={26} /> {t('You’re offline')}</h1>
			<p class="muted">{t('This page isn’t saved on this device yet. Recipes you’ve opened before still work, and shopping lists save your changes until you’re back.')}</p>
		</div>
		{#if recipes?.length}
			<div class="stack saved">
				<h2 class="eyebrow">{t('Saved on this device')}</h2>
				<ul>
					{#each recipes as r (r.slug)}
						<li><a href="/r/{r.slug}"><Icon name="book" size={17} /> <span>{r.name}</span></a></li>
					{/each}
				</ul>
			</div>
		{/if}
		<div class="row actions">
			<button class="btn solid" onclick={() => location.reload()}><Icon name="reset" size={17} /> {t('Try again')}</button>
			<a class="btn ghost" href="/">{t('Back to recipes')}</a>
		</div>
	</div>
</main>

<style>
	.offline { min-height: 100dvh; display: grid; place-items: center; padding: calc(env(safe-area-inset-top) + 24px) 20px calc(env(safe-area-inset-bottom) + 24px);
		background: radial-gradient(ellipse at 50% 30%, var(--surface), var(--bg) 70%); }
	.panel { width: min(460px, 100%); padding: 32px 28px 28px; gap: 22px; }
	.brand { display: flex; justify-content: center; }
	.center { text-align: center; gap: 10px; }
	.title { display: inline-flex; align-items: center; justify-content: center; gap: 10px; margin: 0; font-size: 28px; }
	.saved ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 42vh; overflow-y: auto; }
	.saved a { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px; text-decoration: none; font-family: var(--serif); font-size: 17px; color: var(--ink-2); }
	.saved a span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.saved a:hover { background: color-mix(in srgb, var(--text) 6%, transparent); }
	.actions { justify-content: center; gap: 10px; flex-wrap: wrap; }
</style>
