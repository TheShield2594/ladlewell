<script lang="ts">
	import Plate from '$lib/components/Plate.svelte';
	import { t, tn } from '$lib/i18n';
	let { data } = $props();
</script>

<svelte:head><title>{t('Cookbooks')} · {data.siteName}</title></svelte:head>
<main id="main" class="page stack" style="gap:24px">
	<h1>{t('Cookbooks')}</h1>
	{#if data.books.length}
		<div class="books">
			{#each data.books as b (b.slug)}
				<a class="book card" href="/explore/cookbooks/{b.slug}">
					<div class="covers">{#each b.covers.slice(0, 3) as c}<div class="cv"><Plate src={c} alt="" /></div>{/each}</div>
					<h2>{b.name}</h2>
					{#if b.description}<p class="muted small">{b.description}</p>{/if}
					<p class="small muted">{tn('{n} recipe', '{n} recipes', b.total)}</p>
				</a>
			{/each}
		</div>
	{:else}
		<p class="muted">{t('No cookbooks have been shared here yet.')}</p>
	{/if}
</main>

<style>
	.books { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 18px; }
	.book { padding: 20px; display: grid; gap: 8px; text-decoration: none; }
	.covers { display: flex; justify-content: center; gap: 4px; min-height: 60px; }
	.cv { width: 64px; }
	h2 { font-size: 20px; }
</style>
