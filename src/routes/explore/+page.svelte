<script lang="ts">
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import RecipeCard from '$lib/components/RecipeCard.svelte';
	import { t } from '$lib/i18n';
	let { data } = $props();
	/** This page's address with one value changed (and back to page 1). */
	const withParam = (k: string, v: string | null) => {
		const u = new URLSearchParams(page.url.searchParams);
		if (v) u.set(k, v); else u.delete(k);
		if (k !== 'page') u.delete('page');
		const s = u.toString();
		return s ? `?${s}` : '/explore';
	};
	const allHref = $derived.by(() => {
		const u = new URLSearchParams(page.url.searchParams);
		for (const k of ['category', 'tag', 'page']) u.delete(k);
		return u.toString() ? `?${u}` : '/explore';
	});
	const pages = $derived(Math.ceil(data.results.total / data.perPage));
</script>

<svelte:head><title>{t('Explore')} · {data.siteName}</title></svelte:head>

<main id="main" class="page stack" style="gap:24px">
	<div class="stack" style="gap:6px">
		<h1>{t('Explore recipes')}</h1>
		<p class="muted">{t('Recipes the cooks here have shared. No account needed.')}</p>
	</div>
	<form method="GET" class="search" role="search">
		{#if data.category}<input type="hidden" name="category" value={data.category} />{/if}
		{#if data.tag}<input type="hidden" name="tag" value={data.tag} />{/if}
		<div class="searchbar boxed"><Icon name="search" /><input name="q" value={data.q} placeholder={t('Search by name, ingredient or tag')} aria-label={t('Search recipes')} /></div>
		<select class="select sm" name="sort" aria-label={t('Sort')} onchange={(e) => e.currentTarget.form?.requestSubmit()}>
			<option value="recent" selected={data.sort === 'recent'}>{t('Newest')}</option>
			<option value="name" selected={data.sort === 'name'}>{t('A–Z')}</option>
			<option value="quick" selected={data.sort === 'quick'}>{t('Quickest')}</option>
		</select>
		<button class="btn sm">{t('Search')}</button>
	</form>
	{#if data.terms.categories.length || data.terms.tags.length}
		<div class="chips">
			<a class="chip" class:on={!data.category && !data.tag} aria-current={!data.category && !data.tag ? 'true' : undefined} href={allHref}>{t('All')}</a>
			{#each data.terms.categories as c (c.slug)}<a class="chip" class:on={data.category === c.slug} aria-current={data.category === c.slug ? 'true' : undefined} href={withParam('category', data.category === c.slug ? null : c.slug)}>{c.name}</a>{/each}
			{#each data.terms.tags as tg (tg.slug)}<a class="chip" class:on={data.tag === tg.slug} aria-current={data.tag === tg.slug ? 'true' : undefined} href={withParam('tag', data.tag === tg.slug ? null : tg.slug)}>#{tg.name}</a>{/each}
		</div>
	{/if}
	{#if data.results.close}<p class="muted" role="status">{t('Nothing matches “{q}” exactly. These come close.', { q: data.q })}</p>{/if}
	{#if data.results.total}
		<h2 class="visually-hidden">{t('Recipes')}</h2>
		<div class="grid">{#each data.results.items as r (r.id)}<RecipeCard {r} href="/explore/r/{r.slug}" />{/each}</div>
		{#if pages > 1}
			<nav class="row pager" aria-label={t('Pages')}>
				{#if data.page > 1}<a class="btn sm" href={withParam('page', String(data.page - 1))}>← {t('Previous')}</a>{/if}
				<span class="muted small">{t('Page {n} of {total}', { n: data.page, total: pages })}</span>
				{#if data.page < pages}<a class="btn sm" href={withParam('page', String(data.page + 1))}>{t('Next')} →</a>{/if}
			</nav>
		{/if}
	{:else}
		<div class="empty card"><h2>{t('Nothing found')}</h2><p class="muted">{data.q || data.category || data.tag ? t('Try another word, or clear the filters.') : t('Nothing has been shared here yet.')}</p></div>
	{/if}
</main>

<style>
	.search { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; align-items: center; }
	.search .select { width: auto; }
	.searchbar { display: flex; align-items: center; gap: 10px; padding: 0 14px; height: 44px; border: 1px solid var(--line-strong); border-radius: 999px; background: var(--surface); }
	.searchbar input { flex: 1; border: 0; background: none; font: inherit; color: inherit; }
	.chips { display: flex; flex-wrap: wrap; gap: 6px; }
	.chips a { text-decoration: none; }
	.chips a.on { background: var(--text); color: var(--surface); border-color: var(--text); }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 18px; }
	.pager { justify-content: center; }
	.empty { padding: 32px; text-align: center; display: grid; gap: 8px; }
	@media (max-width: 600px) { .search { grid-template-columns: 1fr auto; } .searchbar { grid-column: 1 / -1; } }
</style>
