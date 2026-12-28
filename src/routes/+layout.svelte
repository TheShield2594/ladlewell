<script lang="ts">
	import '../app.css';
	import { onMount, untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { recordVisit } from '$lib/back';
	import { forgetOtherAccount, startPwa } from '$lib/pwa.svelte';
	import { runTimers } from '$lib/timers.svelte';
	import FormAlert from '$lib/components/FormAlert.svelte';
	import TimerDock from '$lib/components/TimerDock.svelte';
	import { t } from '$lib/i18n';
	import { catalogUrl } from '$lib/i18n/files';
	let { children, data } = $props();
	/** Moves focus itself: following the #main link would add a step to the back button's history. */
	function skip(e: MouseEvent) {
		const main = document.querySelector('main');
		if (!main) return;
		e.preventDefault();
		main.tabIndex = -1;
		main.focus();
	}
	onMount(startPwa);
	afterNavigate(({ to }) => { if (to) recordVisit(to.url.pathname); });
	const catalog = $derived(catalogUrl(data.locale));
	const userId = $derived(data.user?.id);
	$effect(() => forgetOtherAccount(userId));
	$effect(() => { if (userId) return untrack(() => runTimers(userId)); });
</script>

<svelte:head>
	<title>{data.siteName}</title>
	{#if catalog}<link rel="preload" as="fetch" crossorigin="anonymous" href={catalog} />{/if}
	<meta name="apple-mobile-web-app-title" content={data.siteName} />
	<meta name="application-name" content={data.siteName} />
	<link rel="icon" href={data.icons.favicon} type={data.icons.faviconType} />
	<link rel="icon" href={data.icons.i192} type="image/png" sizes="192x192" />
	<link rel="apple-touch-icon" href={data.icons.apple} sizes="180x180" />
</svelte:head>
<a class="skip" href="#main" onclick={skip}>{t('Skip to content')}</a>
{@render children()}
<FormAlert />
{#if userId}<TimerDock />{/if}
