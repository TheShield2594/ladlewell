<script lang="ts">
	// Every route's errors land here. With no connection, a page that was never saved on this device fails to
	// load; that reads as "you're offline", not as a server fault.
	import { page } from '$app/state';
	import { t } from '$lib/i18n';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { pwa } from '$lib/pwa.svelte';

	const offline = $derived(!pwa.online && page.status >= 500);
	const heading = $derived(offline ? t('You’re offline') : page.status === 404 ? t('Page not found') : t('Something went wrong'));
	const detail = $derived(
		offline
			? t('This page isn’t saved on this device yet. Recipes you’ve opened before still work, and shopping lists save your changes until you’re back.')
			: page.status === 404
				? t('That page doesn’t exist, or it has moved.')
				: page.error?.message && page.error.message !== 'Internal Error'
					? page.error.message
					: t('Try again in a moment.')
	);
</script>

<svelte:head><title>{heading} · {page.data.siteName ?? 'Ladlewell'}</title></svelte:head>

<main id="main" class="err-page">
	<div class="panel card stack">
		<div class="brand"><Logo size={36} /></div>
		<div class="center stack">
			{#if !offline}<p class="eyebrow">{page.status}</p>{/if}
			<h1>{#if offline}<Icon name="cloud-off" size={24} />{/if} {heading}</h1>
			<p class="muted">{detail}</p>
		</div>
		<div class="row actions">
			{#if offline}
				<a class="btn solid" href="/offline" data-sveltekit-reload>{t('Saved on this device')}</a>
			{:else}
				<button class="btn solid" onclick={() => location.reload()}><Icon name="reset" size={17} /> {t('Try again')}</button>
			{/if}
			<a class="btn ghost" href="/">{t('Back to recipes')}</a>
		</div>
	</div>
</main>

<style>
	.err-page { min-height: 70dvh; display: grid; place-items: center; padding: 24px 20px; }
	.panel { width: min(440px, 100%); padding: 30px 26px 26px; gap: 20px; }
	.brand { display: flex; justify-content: center; }
	.center { text-align: center; gap: 8px; }
	h1 { display: inline-flex; align-items: center; justify-content: center; gap: 10px; margin: 0; font-size: 26px; }
	.eyebrow { margin: 0; }
	.actions { justify-content: center; gap: 10px; }
</style>
