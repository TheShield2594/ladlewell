<script lang="ts">
	import { t, tn } from '$lib/i18n';
	let { data } = $props();
</script>

<svelte:head><title>{t('Scraper debug')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:20px;max-width:980px">
	<div class="stack" style="gap:6px">
		<h1>{t('Scraper debug')}</h1>
		<p class="muted">{t('See what a recipe page offers and what Ladlewell reads from it. Handy when an import comes out wrong.')}</p>
	</div>
	<form class="row" style="flex-wrap:nowrap">
		<input class="input" name="url" type="url" required value={data.target} placeholder="https://…" aria-label={t('Page address')} />
		<button class="btn solid">{t('Check')}</button>
	</form>
	{#if 'error' in data && data.error}<p class="err" role="alert">{data.error}</p>{/if}
	{#if data.result}
		{@const r = data.result}
		<section class="card pane stack">
			<ul class="rows">
				<li><span class="grow">{t('Status')}</span><span class="mono">{r.status}</span></li>
				<li><span class="grow">{t('Final address')}</span><span class="mono small">{r.finalUrl}</span></li>
				<li><span class="grow">{t('Page title')}</span><span>{r.title}</span></li>
				<li><span class="grow">{t('Size')}</span><span class="mono">{t('{n} KB', { n: Math.round(r.bytes / 1024) })}</span></li>
				<li><span class="grow">{t('JSON-LD blocks')}</span><span class="mono">{r.blocks.length} ({tn('{n} recipe', '{n} recipes', r.blocks.reduce((n, b) => n + b.recipes, 0))})</span></li>
				<li><span class="grow">{t('Microdata recipes')}</span><span class="mono">{r.microdata}</span></li>
			</ul>
		</section>
		<section class="stack">
			<h2>{t('What Ladlewell read')}</h2>
			{#if r.parsed}<pre>{r.parsed}</pre>{:else}<p class="err" role="alert">{r.parseError}</p>{/if}
			{#if r.parsed}<a class="btn sm solid" style="justify-self:start" href="/r/new?url={encodeURIComponent(data.target)}">{t('Import it')}</a>{/if}
		</section>
		{#each r.blocks as b, i}
			<details class="card pane">
				<summary>{t('JSON-LD block {n}', { n: i + 1 })}{b.recipes ? ` · ${t('has a recipe')}` : ''}{b.ok ? '' : ` · ${t('broken')}`}</summary>
				<pre>{b.text}</pre>
			</details>
		{/each}
	{/if}
</div>

<style>
	pre { white-space: pre-wrap; word-break: break-word; font-size: 12.5px; background: var(--surface); padding: 16px; border-radius: 12px; border: 1px solid var(--line); max-height: 520px; overflow: auto; }
	summary { cursor: pointer; }
</style>
