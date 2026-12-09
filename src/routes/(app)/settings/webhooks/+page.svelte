<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	let { data, form } = $props();
	let editing = $state<string | null>(null);
	const blank: { id: string; name: string; url: string; events: string; daily_at: string; enabled: number; last_status: string | null; household_id: string } = { id: '', name: '', url: '', events: '[]', daily_at: '', enabled: 1, last_status: null, household_id: 'home' };
</script>

<svelte:head><title>Webhooks · Settings · Ladlewell</title></svelte:head>

{#snippet hookForm(h: typeof blank)}
	<form method="POST" action="?/save" use:enhance={() => ({ update }) => { editing = null; update(); }} class="stack">
		<input type="hidden" name="id" value={h.id} />
		<div class="grid2">
			<label class="field"><span>Name</span><input class="input" name="name" value={h.name} placeholder="Home Assistant" /></label>
			<label class="field"><span>Address (POST, JSON body)</span><input class="input" name="url" type="url" required value={h.url} placeholder="https://…" /></label>
		</div>
		{#if data.households.length > 1}
			<label class="field"><span>Household (whose meal plan and lists)</span><select class="select" name="household">{#each data.households as hh}<option value={hh.id} selected={hh.id === h.household_id}>{hh.name}</option>{/each}</select></label>
		{/if}
		<label class="field"><span>Every day at (sends today’s meal plan)</span><input class="input" style="max-width:160px" type="time" name="daily" value={h.daily_at ?? ''} /></label>
		<fieldset class="stack" style="gap:6px">
			<legend class="small muted">And whenever…</legend>
			{#each Object.entries(data.events) as [key, label]}
				<label class="row small"><input type="checkbox" name="events" value={key} checked={JSON.parse(h.events).includes(key)} /> {label} <span class="mono muted">{key}</span></label>
			{/each}
		</fieldset>
		{#if h.id}<label class="row small"><input type="checkbox" name="enabled" checked={!!h.enabled} /> Enabled</label>{/if}
		<div class="row"><button class="btn sm solid">Save</button>{#if h.id}<button type="button" class="btn sm ghost" onclick={() => (editing = null)}>Cancel</button>{/if}</div>
	</form>
{/snippet}

<section class="card pane stack">
	<h2>Webhooks</h2>
	<p class="muted">Ladlewell posts JSON to these addresses: today’s meal plan once a day, and events as they happen. Works with Home Assistant, ntfy, n8n, Discord bridges and the like.</p>
	{#if form?.tested}<p class={form.tested === 'ok' ? 'ok' : 'err'}>{form.tested === 'ok' ? 'Test sent.' : 'The test didn’t go through. See the status below.'}</p>{/if}
	{#if form?.error}<p class="err small">{form.error}</p>{/if}
	<ul class="rows">
		{#each data.hooks as h (h.id)}
			<li style="display:block">
				{#if editing === h.id}
					{@render hookForm({ ...h, daily_at: h.daily_at ?? '' })}
				{:else}
					<div class="row">
						<span class="grow"><span class="serif">{h.name}</span>{#if !h.enabled}<span class="small muted"> · off</span>{/if}<br /><span class="small muted mono">{h.url}</span>
							<br /><span class="small muted">{h.daily_at ? `Daily at ${h.daily_at}` : 'No daily post'} · {JSON.parse(h.events).length} event(s){h.last_status ? ` · last: ${h.last_status}` : ''}</span></span>
						<form method="POST" action="?/test" use:enhance><input type="hidden" name="id" value={h.id} /><button class="btn sm ghost">Test</button></form>
						<button class="btn sm ghost" onclick={() => (editing = h.id)}><Icon name="edit" size={16} /></button>
						<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm(`Delete ${h.name}?`)) cancel(); }}><input type="hidden" name="id" value={h.id} /><button class="icon-btn" aria-label="Delete"><Icon name="trash" size={16} /></button></form>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
</section>

<section class="card pane stack">
	<h2>Add a webhook</h2>
	{@render hookForm(blank)}
</section>
