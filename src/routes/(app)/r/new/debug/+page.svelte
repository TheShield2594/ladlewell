<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><title>Scraper debug · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:20px;max-width:980px">
	<div class="stack" style="gap:6px">
		<h1>Scraper debug</h1>
		<p class="muted">See what a recipe page offers and what Ladlewell reads from it. Handy when an import comes out wrong.</p>
	</div>
	<form class="row" style="flex-wrap:nowrap">
		<input class="input" name="url" type="url" required value={data.target} placeholder="https://…" aria-label="Page address" />
		<button class="btn solid">Check</button>
	</form>
	{#if 'error' in data && data.error}<p class="err">{data.error}</p>{/if}
	{#if data.result}
		{@const r = data.result}
		<section class="card pane stack">
			<ul class="rows">
				<li><span class="grow">Status</span><span class="mono">{r.status}</span></li>
				<li><span class="grow">Final address</span><span class="mono small">{r.finalUrl}</span></li>
				<li><span class="grow">Page title</span><span>{r.title}</span></li>
				<li><span class="grow">Size</span><span class="mono">{Math.round(r.bytes / 1024)} KB</span></li>
				<li><span class="grow">JSON-LD blocks</span><span class="mono">{r.blocks.length} ({r.blocks.reduce((n, b) => n + b.recipes, 0)} recipe)</span></li>
				<li><span class="grow">Microdata recipes</span><span class="mono">{r.microdata}</span></li>
			</ul>
		</section>
		<section class="stack">
			<h2>What Ladlewell read</h2>
			{#if r.parsed}<pre>{r.parsed}</pre>{:else}<p class="err">{r.parseError}</p>{/if}
			{#if r.parsed}<a class="btn sm solid" style="justify-self:start" href="/r/new?url={encodeURIComponent(data.target)}">Import it</a>{/if}
		</section>
		{#each r.blocks as b, i}
			<details class="card pane">
				<summary>JSON-LD block {i + 1}{b.recipes ? ' · has a recipe' : ''}{b.ok ? '' : ' · broken'}</summary>
				<pre>{b.text}</pre>
			</details>
		{/each}
	{/if}
</div>

<style>
	pre { white-space: pre-wrap; word-break: break-word; font-size: 12.5px; background: var(--surface); padding: 16px; border-radius: 12px; border: 1px solid var(--line); max-height: 520px; overflow: auto; }
	summary { cursor: pointer; }
</style>
