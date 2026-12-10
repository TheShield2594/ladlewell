<script lang="ts">
	import RecipeCard from '$lib/components/RecipeCard.svelte';
	import { t } from '$lib/i18n';
	let { data } = $props();
</script>

<svelte:head><title>{data.book.name} · {data.siteName}</title></svelte:head>
<main class="page stack" style="gap:24px">
	<a class="small muted" href="/explore/cookbooks">← {t('Cookbooks')}</a>
	<div class="stack" style="gap:8px">
		<p class="eyebrow">{t('Cookbook')}</p>
		<h1>{data.book.name}</h1>
		{#if data.book.description}<p class="muted serif">{data.book.description}</p>{/if}
	</div>
	{#if data.results.total}
		<div class="grid">{#each data.results.items as r (r.id)}<RecipeCard {r} href="/explore/r/{r.slug}" />{/each}</div>
	{:else}
		<p class="muted">{t('Nothing in this cookbook has been shared yet.')}</p>
	{/if}
</main>

<style>
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 18px; }
</style>
