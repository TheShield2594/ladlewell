<script lang="ts">
	import RecipeCard from '$lib/components/RecipeCard.svelte';
	import { t } from '$lib/i18n';
	import { page } from '$app/state';
	let { data } = $props();
	const pages = $derived(Math.ceil(data.results.total / data.perPage));
	const pageHref = (n: number) => {
		const u = new URLSearchParams(page.url.searchParams);
		if (n > 1) u.set('page', String(n)); else u.delete('page');
		return u.toString() ? `?${u}` : page.url.pathname;
	};
</script>

<svelte:head><title>{data.book.name} · {data.siteName}</title></svelte:head>
<main id="main" class="page stack" style="gap:24px">
	<a class="small muted" href="/explore/cookbooks">← {t('Cookbooks')}</a>
	<div class="stack" style="gap:8px">
		<p class="eyebrow">{t('Cookbook')}</p>
		<h1>{data.book.name}</h1>
		{#if data.book.description}<p class="muted serif">{data.book.description}</p>{/if}
	</div>
	{#if data.results.total}
		<h2 class="visually-hidden">{t('Recipes')}</h2>
		<div class="grid">{#each data.results.items as r (r.id)}<RecipeCard {r} href="/explore/r/{r.slug}" />{/each}</div>
		{#if pages > 1}
			<nav class="row pager" aria-label={t('Pages')}>
				{#if data.page > 1}<a class="btn sm" href={pageHref(data.page - 1)}>← {t('Previous')}</a>{/if}
				<span class="muted small">{t('Page {n} of {total}', { n: data.page, total: pages })}</span>
				{#if data.page < pages}<a class="btn sm" href={pageHref(data.page + 1)}>{t('Next')} →</a>{/if}
			</nav>
		{/if}
	{:else}
		<p class="muted">{t('Nothing in this cookbook has been shared yet.')}</p>
	{/if}
</main>

<style>
	.pager { justify-content: center; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 18px; }
</style>
