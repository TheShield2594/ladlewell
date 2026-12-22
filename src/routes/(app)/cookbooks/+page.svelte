<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import { t, tn } from '$lib/i18n';
	let { data } = $props();
</script>

<svelte:head><title>{t('Cookbooks')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:24px">
	<div class="spread wrap">
		<div class="stack" style="gap:6px"><h1>{t('Cookbooks')}</h1><p class="muted">{t('Shelves that fill themselves from your tags and categories.')}</p></div>
		{#if data.books.length}<a class="btn solid" href="/cookbooks/new"><Icon name="plus" size={18} /> {t('New cookbook')}</a>{/if}
	</div>
	{#if data.books.length}
		<div class="books">
			{#each data.books as b (b.id)}
				<a class="book card" href="/cookbooks/{b.slug}">
					<div class="stack-plates">
						{#each b.covers.slice(0, 3) as src, i}<span class="p" style="--i:{i}"><Plate {src} /></span>{/each}
						{#if !b.covers.length}<span class="p" style="--i:0"><Plate src={null} /></span>{/if}
					</div>
					<h2>{b.name}</h2>
					<p class="small muted">{tn('{n} recipe', '{n} recipes', b.total)}{b.description ? ` · ${b.description}` : ''}</p>
				</a>
			{/each}
		</div>
	{:else}
		<div class="card pane stack" style="justify-items:center;text-align:center">
			<h2>{t('No cookbooks yet')}</h2>
			<p class="muted">{t('Make one for “Weeknight”, “Baking” or “Under 30 minutes”. It picks recipes by tag, category, tool or time.')}</p>
			<a class="btn solid" href="/cookbooks/new">{t('Make a cookbook')}</a>
		</div>
	{/if}
</div>

<style>
	.books { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 18px; }
	.book { padding: 24px 20px; text-decoration: none; display: grid; gap: 6px; transition: transform 0.25s var(--ease); }
	@media (hover: hover) { .book:hover { transform: translateY(-3px); } }
	.book h2 { font-size: 22px; }
	.stack-plates { position: relative; height: 120px; margin-bottom: 12px; }
	.p { position: absolute; width: 110px; top: 0; left: calc(var(--i) * 56px); z-index: calc(3 - var(--i)); filter: drop-shadow(0 4px 10px rgb(0 0 0 / 0.12)); }
</style>
