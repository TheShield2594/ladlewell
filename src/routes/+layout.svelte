<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { forgetOtherAccount, startPwa } from '$lib/pwa.svelte';
	let { children, data } = $props();
	onMount(startPwa);
	$effect(() => forgetOtherAccount(data.user?.id));
</script>

<svelte:head>
	<title>{data.siteName}</title>
	<meta name="apple-mobile-web-app-title" content={data.siteName} />
	<meta name="application-name" content={data.siteName} />
	<link rel="icon" href={data.icons.favicon} type={data.icons.faviconType} />
	<link rel="icon" href={data.icons.i192} type="image/png" sizes="192x192" />
	<link rel="apple-touch-icon" href={data.icons.apple} sizes="180x180" />
</svelte:head>
<svelte:body />
{@render children()}
