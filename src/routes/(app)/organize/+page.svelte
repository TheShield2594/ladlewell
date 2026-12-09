<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	let { data, form } = $props();
	let filter = $state('');
	let merging = $state<string | null>(null);
	const tabs = [
		{ id: 'categories', label: 'Categories' },
		{ id: 'tags', label: 'Tags' },
		{ id: 'tools', label: 'Tools' },
		{ id: 'foods', label: 'Foods & aisles' },
		{ id: 'units', label: 'Units' }
	];
	const match = (s: string) => !filter || s.toLowerCase().includes(filter.toLowerCase());
	const keep = () => ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const submitOnChange = (e: Event) => (e.currentTarget as HTMLInputElement).form?.requestSubmit();
</script>

<svelte:head><title>Organize · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:20px;max-width:900px">
	<div class="stack" style="gap:6px">
		<h1>Organize</h1>
		<p class="muted">Tidy what importing leaves behind. Rename to fix spelling; give two things the same name to merge them. Changes reach every recipe, list and the pantry.</p>
	</div>
	<nav class="subnav">{#each tabs as t}<a href="?tab={t.id}" class:on={data.tab === t.id}>{t.label}</a>{/each}</nav>
	<input class="input" bind:value={filter} placeholder="Filter…" aria-label="Filter" />
	{#if form?.done}<p class="ok small">{form.done}</p>{/if}
	{#if form?.error}<p class="err small">{form.error}</p>{/if}

	{#if data.terms.length || ['categories', 'tags', 'tools'].includes(data.tab)}
		<ul class="rows card pane">
			{#each data.terms.filter((t) => match(t.name)) as t (t.id)}
				<li>
					<form method="POST" action="?/renameTerm" use:enhance={keep} class="grow">
						<input type="hidden" name="id" value={t.id} />
						<input class="inline" name="name" value={t.name} onchange={submitOnChange} aria-label="Name" />
					</form>
					<a class="small muted" href="/?{data.tab === 'tags' ? 'tag' : 'category'}={t.slug}">{t.count} recipe{t.count === 1 ? '' : 's'}</a>
					{#if merging === t.id}
						<form method="POST" action="?/mergeTerm" use:enhance={() => ({ update }) => { merging = null; update(); }} class="row" style="flex-wrap:nowrap">
							<input type="hidden" name="id" value={t.id} />
							<select class="select sm" name="into" required><option value="">Merge into…</option>{#each data.terms.filter((o) => o.id !== t.id) as o}<option value={o.id}>{o.name}</option>{/each}</select>
							<button class="btn sm">Merge</button>
						</form>
					{:else}
						<button class="btn sm ghost" onclick={() => (merging = t.id)}>Merge</button>
					{/if}
					<form method="POST" action="?/deleteTerm" use:enhance={({ cancel }) => { if (!confirm(`Delete “${t.name}”? Recipes keep everything else.`)) cancel(); }}>
						<input type="hidden" name="id" value={t.id} /><button class="icon-btn" aria-label="Delete {t.name}"><Icon name="trash" size={16} /></button>
					</form>
				</li>
			{:else}
				<li class="muted">Nothing here yet.</li>
			{/each}
		</ul>
	{:else if data.tab === 'foods'}
		<datalist id="aisles">{#each data.aisles as a}<option value={a}></option>{/each}</datalist>
		<ul class="rows card pane">
			{#each data.foods.filter((f) => match(f.name)) as f (f.name)}
				<li>
					<form method="POST" action="?/renameText" use:enhance={keep} class="grow">
						<input type="hidden" name="column" value="food" /><input type="hidden" name="from" value={f.name} />
						<input class="inline" name="to" value={f.name} onchange={submitOnChange} aria-label="Food name" />
					</form>
					<span class="small muted">{f.recipes} recipe{f.recipes === 1 ? '' : 's'}</span>
					<form method="POST" action="?/aisle" use:enhance={keep}>
						<input type="hidden" name="food" value={f.name} />
						<input class="input aisle" name="aisle" list="aisles" value={f.aisle ?? ''} placeholder="Aisle: automatic" onchange={submitOnChange} aria-label="Aisle for {f.name}" />
					</form>
				</li>
			{:else}
				<li class="muted">No foods yet.</li>
			{/each}
		</ul>
	{:else}
		<ul class="rows card pane">
			{#each data.units.filter((u) => match(u.name)) as u (u.name)}
				<li>
					<form method="POST" action="?/renameText" use:enhance={keep} class="grow">
						<input type="hidden" name="column" value="unit" /><input type="hidden" name="from" value={u.name} />
						<input class="inline" name="to" value={u.name} onchange={submitOnChange} aria-label="Unit name" />
					</form>
					<span class="small muted">{u.uses} use{u.uses === 1 ? '' : 's'}</span>
				</li>
			{:else}
				<li class="muted">No units yet.</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.inline { width: 100%; border: 1px solid transparent; background: none; padding: 6px 8px; border-radius: 8px; font-family: var(--serif); font-size: 16px; color: inherit; }
	.inline:hover { border-color: var(--line); }
	.inline:focus { outline: none; border-color: var(--text); background: var(--surface); }
	.aisle { width: 170px; min-height: 34px; padding: 4px 10px; font-size: 14px; }
	.select.sm { min-height: 34px; padding: 4px 8px; width: auto; }
	.rows.card { padding-top: 8px; padding-bottom: 8px; }
	@media (max-width: 640px) { .rows li { flex-wrap: wrap; } .aisle { width: 140px; } }
</style>
