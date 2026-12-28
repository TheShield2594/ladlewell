<script lang="ts">
	import PublicRecipe from '$lib/components/PublicRecipe.svelte';
	import { t } from '$lib/i18n';
	let { data } = $props();
	const r = $derived(data.recipe);
</script>

<svelte:head><title>{r.name} · {data.siteName}</title><meta property="og:title" content={r.name} /><meta property="og:description" content={r.description} /></svelte:head>
<main id="main" class="page stack" style="gap:28px;max-width:760px">
	<a class="small muted" href="/explore">← {t('Explore recipes')}</a>
	<PublicRecipe {r} explore />
</main>
