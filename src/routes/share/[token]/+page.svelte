<script lang="ts">
	import Logo from '$lib/components/Logo.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import { formatMinutes, ingredientColumns } from '$lib/format';
	import { t, locale } from '$lib/i18n';
	let { data } = $props();
	const r = data.recipe;
</script>

<svelte:head><title>{r.name}</title><meta property="og:title" content={r.name} /><meta property="og:description" content={r.description} /></svelte:head>
<main id="main" class="page stack" style="gap:28px;max-width:760px">
	<div style="display:flex;justify-content:center"><Logo size={28} /></div>
	<div style="width:min(300px,70vw);margin:0 auto"><Plate src={r.image} alt={r.name} sizes="300px" /></div>
	<div class="stack" style="gap:10px;text-align:center">
		<h1>{r.name}</h1>
		{#if r.totalMinutes}<p class="muted">{formatMinutes(r.totalMinutes, locale())}{r.servings ? ` · ${t('serves {n}', { n: r.servings })}` : ''}</p>{/if}
		{#if r.description}<p class="serif" style="font-size:17px">{r.description}</p>{/if}
	</div>
	<section class="stack" style="gap:4px"><h2>{t('Ingredients')}</h2>
		{#each r.ingredients as i}{@const c = ingredientColumns(i)}<div class="leader serif"><span>{c.what}</span>{#if c.amount}<span class="dots"></span><span class="amt">{c.amount}</span>{/if}</div>{/each}
	</section>
	<section class="stack"><h2>{t('Method')}</h2>
		<ol style="display:grid;gap:14px;padding-left:22px">{#each r.steps as s}<li class="serif" style="font-size:17px;line-height:1.6">{s.text}</li>{/each}</ol>
	</section>
	<p class="muted small" style="text-align:center">{t('Shared from Ladlewell')}</p>
</main>
