<script lang="ts">
	import type { CookbookFilter } from '$lib/server/cookbooks';
	type Term = { name: string; slug: string; count: number };
	let { name = '', description = '', filter = {}, terms, action = '', submit = 'Save' }: {
		name?: string; description?: string; filter?: CookbookFilter; terms: { categories: Term[]; tags: Term[]; tools: Term[] }; action?: string; submit?: string;
	} = $props();
	const groups = [
		{ key: 'categories', label: 'Categories' },
		{ key: 'tags', label: 'Tags' },
		{ key: 'tools', label: 'Tools' }
	] as const;
</script>

<form method="POST" {action} class="card pane stack">
	<div class="grid2">
		<label class="field"><span>Name</span><input class="input" name="name" value={name} required placeholder="Weeknight dinners" /></label>
		<label class="field"><span>Description</span><input class="input" name="description" value={description} placeholder="Optional" /></label>
	</div>
	<p class="small muted">A cookbook is a saved shelf: it shows every recipe that matches, including ones you add later.</p>
	{#each groups as g}
		{#if terms[g.key].length}
			<fieldset class="stack" style="gap:8px">
				<legend class="eyebrow">{g.label}</legend>
				<div class="row" style="gap:6px">
					{#each terms[g.key] as t}
						<label class="pick"><input type="checkbox" name={g.key} value={t.slug} checked={filter[g.key]?.includes(t.slug)} /><span class="chip soft">{t.name} <span class="muted">{t.count}</span></span></label>
					{/each}
				</div>
			</fieldset>
		{/if}
	{/each}
	<div class="row">
		<label class="row small"><input type="checkbox" name="requireAll" checked={filter.requireAll} /> Must match everything picked (otherwise any)</label>
		<label class="row small"><input type="checkbox" name="favorites" checked={filter.favorites} /> Only my favorites</label>
	</div>
	<div class="grid2">
		<label class="field"><span>Ready in at most (minutes)</span><input class="input" type="number" min="0" name="maxMinutes" value={filter.maxMinutes ?? ''} /></label>
		<label class="field"><span>Words to search for</span><input class="input" name="q" value={filter.q ?? ''} placeholder="e.g. chicken" /></label>
	</div>
	<button class="btn solid" style="justify-self:start">{submit}</button>
</form>

<style>
	fieldset { border: 0; padding: 0; margin: 0; }
	.pick input { position: absolute; opacity: 0; pointer-events: none; }
	.pick .chip { cursor: pointer; }
	.pick input:checked + .chip { background: var(--text); color: var(--surface); border-color: var(--text); }
	.pick input:checked + .chip .muted { color: inherit; opacity: 0.7; }
	.pick input:focus-visible + .chip { outline: 2px solid var(--ember); outline-offset: 2px; }
</style>
