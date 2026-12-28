<script lang="ts">
	import Plate from '$lib/components/Plate.svelte';
	import { formatMinutes, ingredientColumns, webUrl } from '$lib/format';
	import { t, locale } from '$lib/i18n';
	import type { PublicRecipe } from '$lib/server/explore';

	/** A recipe for people without an account: the explore pages and share links. `explore`: sub-recipes link to their explore page. */
	let { r, explore = false }: { r: PublicRecipe; explore?: boolean } = $props();
	const facts = $derived(
		[
			r.prepMinutes ? `${t('Prep')} ${formatMinutes(r.prepMinutes, locale())}` : '',
			r.cookMinutes ? `${t('Cook')} ${formatMinutes(r.cookMinutes, locale())}` : '',
			r.totalMinutes ? `${t('Total')} ${formatMinutes(r.totalMinutes, locale())}` : '',
			r.servings ? t('serves {n}', { n: r.servings }) : r.yieldText ?? '',
			r.cookTemp ?? ''
		].filter(Boolean)
	);
	const source = $derived(webUrl(r.sourceUrl));
</script>

<div style="width:min(300px,70vw);margin:0 auto"><Plate src={r.image} alt={r.name} sizes="300px" /></div>
<div class="stack" style="gap:10px;text-align:center">
	<h1>{r.name}</h1>
	{#if facts.length}<p class="muted">{facts.join(' · ')}</p>{/if}
	{#if r.description}<p class="serif" style="font-size:17px">{r.description}</p>{/if}
	{#if r.categories.length || r.tags.length}
		<div class="row" style="justify-content:center;gap:6px">
			{#each r.categories as c}<span class="chip soft">{c}</span>{/each}
			{#each r.tags as tg}<span class="chip soft">#{tg}</span>{/each}
		</div>
	{/if}
</div>
<section class="stack" style="gap:4px"><h2>{t('Ingredients')}</h2>
	{#each r.ingredients as i, n}
		{@const c = ingredientColumns(i)}
		{#if i.section && i.section !== r.ingredients[n - 1]?.section}<h3 class="eyebrow sec">{i.section}</h3>{/if}
		<div class="leader serif"><span>{#if explore && i.refSlug}<a href="/explore/r/{i.refSlug}">{c.what}</a>{:else}{c.what}{/if}</span>{#if c.amount}<span class="dots"></span><span class="amt">{c.amount}</span>{/if}</div>
	{/each}
</section>
{#if r.tools.length}<p class="small muted">{t('Tools')}: {r.tools.join(', ')}</p>{/if}
<section class="stack"><h2>{t('Method')}</h2>
	<ol style="display:grid;gap:14px;padding-left:22px">{#each r.steps as s, n}<li class="serif" style="font-size:17px;line-height:1.6">{#if s.section && s.section !== r.steps[n - 1]?.section}<b>{s.section}. </b>{/if}{s.text}</li>{/each}</ol>
</section>
{#if r.notes.length}
	<section class="stack"><h2>{t('Notes')}</h2>
		{#each r.notes as n}<div class="stack" style="gap:4px">{#if n.title}<h3 class="serif">{n.title}</h3>{/if}<p class="serif" style="white-space:pre-line">{n.text}</p></div>{/each}
	</section>
{/if}
{#if source}<p class="small muted" style="text-align:center"><a href={source} rel="noopener noreferrer nofollow">{t('Original recipe')}</a></p>{/if}

<style>
	.sec { margin-top: 12px; }
</style>
