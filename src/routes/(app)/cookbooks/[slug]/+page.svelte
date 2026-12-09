<script lang="ts">
	import { enhance } from '$app/forms';
	import CookbookForm from '$lib/components/CookbookForm.svelte';
	import RecipeCard from '$lib/components/RecipeCard.svelte';
	import Icon from '$lib/components/Icon.svelte';
	let { data } = $props();
	const b = $derived(data.book);
	const picked = $derived(
		[
			...(b.filter.categories ?? []).map((s) => data.terms.categories.find((t) => t.slug === s)?.name ?? s),
			...(b.filter.tags ?? []).map((s) => '#' + (data.terms.tags.find((t) => t.slug === s)?.name ?? s)),
			...(b.filter.tools ?? []).map((s) => data.terms.tools.find((t) => t.slug === s)?.name ?? s)
		]
	);
</script>

<svelte:head><title>{b.name} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:24px">
	<a class="small muted" href="/cookbooks">← Cookbooks</a>
	<div class="spread">
		<div class="stack" style="gap:8px">
			<p class="eyebrow">Cookbook</p>
			<h1>{b.name}</h1>
			{#if b.description}<p class="muted serif">{b.description}</p>{/if}
			<div class="row small muted" style="gap:6px">
				{#each picked as p}<span class="chip soft">{p}</span>{/each}
				{#if b.filter.maxMinutes}<span class="chip soft"><Icon name="clock" size={14} /> ≤ {b.filter.maxMinutes}m</span>{/if}
				{#if b.filter.favorites}<span class="chip soft"><Icon name="heart" size={14} /> favorites</span>{/if}
				{#if picked.length > 1}<span>{b.filter.requireAll ? 'all of these' : 'any of these'}</span>{/if}
			</div>
		</div>
		<div class="row">
			<a class="btn sm" href="?edit"><Icon name="edit" size={16} /> Edit</a>
			<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm(`Delete the “${b.name}” cookbook? The recipes stay.`)) cancel(); }}>
				<button class="btn sm ghost danger"><Icon name="trash" size={16} /></button>
			</form>
		</div>
	</div>

	{#if data.editing}
		<CookbookForm action="?/save" name={b.name} description={b.description} filter={b.filter} terms={data.terms} />
	{/if}

	{#if data.results.total}
		<section class="grid">{#each data.results.items as r (r.id)}<RecipeCard {r} />{/each}</section>
	{:else}
		<p class="muted">No recipes match yet. <a href="?edit">Change what goes in</a>.</p>
	{/if}
</div>

<style>
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; }
	@media (max-width: 600px) { .grid { grid-template-columns: repeat(2, 1fr); gap: 12px; } }
</style>
