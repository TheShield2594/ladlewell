<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	import { t, tn } from '$lib/i18n';
	let { data, form } = $props();
	let filter = $state('');
	let merging = $state<string | null>(null);
	const tabs = $derived([
		{ id: 'categories', label: t('Categories') },
		{ id: 'tags', label: t('Tags') },
		{ id: 'tools', label: t('Tools') },
		{ id: 'foods', label: t('Foods & aisles') },
		{ id: 'units', label: t('Units') }
	]);
	const match = (s: string) => !filter || s.toLowerCase().includes(filter.toLowerCase());
	const keep = () => ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const submitOnChange = (e: Event) => (e.currentTarget as HTMLInputElement).form?.requestSubmit();
</script>

<svelte:head><title>{t('Organize')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:20px;max-width:900px">
	<div class="stack" style="gap:6px">
		<h1>{t('Organize')}</h1>
		<p class="muted">{t('Tidy what importing leaves behind. Rename to fix spelling; give two things the same name to merge them. Changes reach every recipe, list and the pantry.')}</p>
	</div>
	<nav class="subnav">{#each tabs as tab}<a href="?tab={tab.id}" class:on={data.tab === tab.id}>{tab.label}</a>{/each}</nav>
	<input class="input" bind:value={filter} placeholder={t('Filter…')} aria-label={t('Filter')} />
	{#if form?.done}<p class="ok small">{form.done}</p>{/if}
	{#if form?.error}<p class="err small">{form.error}</p>{/if}

	{#if data.terms.length || ['categories', 'tags', 'tools'].includes(data.tab)}
		<ul class="rows card pane">
			{#each data.terms.filter((x) => match(x.name)) as term (term.id)}
				<li>
					<form method="POST" action="?/renameTerm" use:enhance={keep} class="grow">
						<input type="hidden" name="id" value={term.id} />
						<input class="inline" name="name" value={term.name} onchange={submitOnChange} aria-label={t('Name')} />
					</form>
					<a class="small muted" href="/?{data.tab === 'tags' ? 'tag' : 'category'}={term.slug}">{tn('{n} recipe', '{n} recipes', term.count)}</a>
					{#if merging === term.id}
						<form method="POST" action="?/mergeTerm" use:enhance={() => ({ update }) => { merging = null; update(); }} class="row" style="flex-wrap:nowrap">
							<input type="hidden" name="id" value={term.id} />
							<select class="select sm" name="into" required><option value="">{t('Merge into…')}</option>{#each data.terms.filter((o) => o.id !== term.id) as o}<option value={o.id}>{o.name}</option>{/each}</select>
							<button class="btn sm">{t('Merge')}</button>
						</form>
					{:else}
						<button class="btn sm ghost" onclick={() => (merging = term.id)}>{t('Merge')}</button>
					{/if}
					<form method="POST" action="?/deleteTerm" use:enhance={({ cancel }) => { if (!confirm(t('Delete “{name}”? Recipes keep everything else.', { name: term.name }))) cancel(); }}>
						<input type="hidden" name="id" value={term.id} /><button class="icon-btn" aria-label={t('Delete {name}', { name: term.name })}><Icon name="trash" size={16} /></button>
					</form>
				</li>
			{:else}
				<li class="muted">{t('Nothing here yet.')}</li>
			{/each}
		</ul>
	{:else if data.tab === 'foods'}
		<datalist id="aisles">{#each data.aisles as a}<option value={a}></option>{/each}</datalist>
		<ul class="rows card pane">
			{#each data.foods.filter((f) => match(f.name)) as f (f.name)}
				<li>
					<form method="POST" action="?/renameText" use:enhance={keep} class="grow">
						<input type="hidden" name="column" value="food" /><input type="hidden" name="from" value={f.name} />
						<input class="inline" name="to" value={f.name} onchange={submitOnChange} aria-label={t('Food name')} />
					</form>
					<span class="small muted">{tn('{n} recipe', '{n} recipes', f.recipes)}</span>
					<form method="POST" action="?/aisle" use:enhance={keep}>
						<input type="hidden" name="food" value={f.name} />
						<input class="input aisle" name="aisle" list="aisles" value={f.aisle ?? ''} placeholder={t('Aisle: automatic')} onchange={submitOnChange} aria-label={t('Aisle for {name}', { name: f.name })} />
					</form>
				</li>
			{:else}
				<li class="muted">{t('No foods yet.')}</li>
			{/each}
		</ul>
	{:else}
		<ul class="rows card pane">
			{#each data.units.filter((u) => match(u.name)) as u (u.name)}
				<li>
					<form method="POST" action="?/renameText" use:enhance={keep} class="grow">
						<input type="hidden" name="column" value="unit" /><input type="hidden" name="from" value={u.name} />
						<input class="inline" name="to" value={u.name} onchange={submitOnChange} aria-label={t('Unit name')} />
					</form>
					<span class="small muted">{tn('{n} use', '{n} uses', u.uses)}</span>
				</li>
			{:else}
				<li class="muted">{t('No units yet.')}</li>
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
