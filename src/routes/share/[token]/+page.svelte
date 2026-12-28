<script lang="ts">
	import Logo from '$lib/components/Logo.svelte';
	import PublicRecipe from '$lib/components/PublicRecipe.svelte';
	import { t } from '$lib/i18n';
	let { data } = $props();
	const r = $derived(data.recipe);
</script>

<svelte:head><title>{r.name}</title><meta property="og:title" content={r.name} /><meta property="og:description" content={r.description} /></svelte:head>
<main id="main" class="page stack" style="gap:28px;max-width:760px">
	<div style="display:flex;justify-content:center"><Logo size={28} /></div>
	<PublicRecipe {r} />
	<p class="muted small" style="text-align:center">{t('Shared from Ladlewell')}</p>
</main>
