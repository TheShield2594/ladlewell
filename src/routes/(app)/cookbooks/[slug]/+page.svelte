<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { goto } from '$app/navigation';
	import CookbookForm from '$lib/components/CookbookForm.svelte';
	import RecipeCard from '$lib/components/RecipeCard.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { t } from '$lib/i18n';
	let { data, form } = $props();
	const b = $derived(data.book);
	const picked = $derived(
		[
			...(b.filter.categories ?? []).map((s) => data.terms.categories.find((x) => x.slug === s)?.name ?? s),
			...(b.filter.tags ?? []).map((s) => '#' + (data.terms.tags.find((x) => x.slug === s)?.name ?? s)),
			...(b.filter.tools ?? []).map((s) => data.terms.tools.find((x) => x.slug === s)?.name ?? s)
		]
	);
</script>

<svelte:head><title>{b.name} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:24px">
	<a class="small muted back-link" href="/cookbooks">← {t('Cookbooks')}</a>
	<div class="spread wrap">
		<div class="stack" style="gap:8px">
			<p class="eyebrow">{t('Cookbook')}</p>
			<h1>{b.name}</h1>
			{#if b.description}<p class="muted serif">{b.description}</p>{/if}
			<div class="row small muted" style="gap:6px">
				{#each picked as p}<span class="chip soft">{p}</span>{/each}
				{#if b.filter.maxMinutes}<span class="chip soft"><Icon name="clock" size={14} /> {t('≤ {n}m', { n: b.filter.maxMinutes })}</span>{/if}
				{#if b.filter.favorites}<span class="chip soft"><Icon name="heart" size={14} /> {t('favorites')}</span>{/if}
				{#if b.householdId && data.householdName}<span class="chip soft">{t('Only {household}', { household: data.householdName })}</span>{/if}
				{#if b.public && data.explore}<a class="chip soft" href="/explore/cookbooks/{b.slug}">{t('public')}</a>{/if}
				{#if picked.length > 1}<span>{b.filter.requireAll ? t('all of these') : t('any of these')}</span>{/if}
			</div>
		</div>
		<div class="row">
			{#if data.results.total}<a class="btn sm" href="/cookbooks/{b.slug}/pdf" download data-sveltekit-reload><Icon name="download" size={16} /> {t('PDF')}</a>{/if}
			{#if data.canChange}
				<a class="btn sm" href="?edit"><Icon name="edit" size={16} /> {t('Edit')}</a>
				<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm(t('Delete the “{name}” cookbook? The recipes stay.', { name: b.name }))) return cancel(); return async ({ result, update }) => (result.type === 'redirect' ? goto(result.location, { replaceState: true, invalidateAll: true }) : update()); }}>
					<button class="btn sm ghost danger" aria-label={t('Delete cookbook')}><Icon name="trash" size={16} /></button>
				</form>
			{/if}
		</div>
	</div>

	{#if data.results.total && data.pdfGaps}<p class="small muted">{t('The PDF will leave out some letters, because its font doesn’t have them.')}</p>{/if}

	{#if data.editing}
		{#if form?.error}<p class="err small" role="alert">{form.error}</p>{/if}
	<CookbookForm action="?/save" name={b.name} description={b.description} filter={b.filter} terms={data.terms} households={data.households} household={b.householdId} isPublic={b.public} explore={data.explore} />
	{/if}

	{#if data.results.total}
		<h2 class="visually-hidden">{t('Recipes')}</h2>
		<section class="grid">{#each data.results.items as r (r.id)}<RecipeCard {r} />{/each}</section>
	{:else}
		<p class="muted">{t('No recipes match yet.')}{#if data.canChange} <a href="?edit">{t('Change what goes in')}</a>.{/if}</p>
	{/if}
</div>

<style>
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; }
	@media (max-width: 600px) { .grid { grid-template-columns: repeat(2, 1fr); gap: 12px; } }
</style>
