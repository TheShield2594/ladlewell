<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	let { data, form } = $props();
	let rows = $state(data.actions.length ? data.actions.map((a) => ({ ...a })) : [{ label: '', url: '' }]);
</script>

<svelte:head><title>Site · Settings · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>Site</h2>
	<form method="POST" action="?/site" use:enhance class="stack">
		<label class="field"><span>Name shown in the browser tab and on sign-in</span><input class="input" name="name" value={data.site.name} maxlength="60" /></label>
		<label class="row"><input type="checkbox" name="allowSignup" checked={data.site.allowSignup} /> Let anyone with the address create an account</label>
		<p class="small muted">Leave this off and use invite links from Household instead, unless Ladlewell is only reachable on your home network.</p>
		<div class="row"><button class="btn sm solid">Save</button>{#if form?.saved}<span class="small muted">Saved.</span>{/if}</div>
	</form>
</section>

<section class="card pane stack">
	<h2>Recipe actions</h2>
	<p class="muted">Custom links in every recipe’s ⋯ menu, like Mealie’s recipe actions. Use <code class="mono">{'{name}'}</code>, <code class="mono">{'{slug}'}</code>, <code class="mono">{'{id}'}</code> or <code class="mono">{'{url}'}</code> (the source page).</p>
	<form method="POST" action="?/recipeActions" use:enhance={() => ({ update }) => update({ reset: false })} class="stack">
		{#each rows as row, i}
			<div class="row" style="flex-wrap:nowrap">
				<input class="input" style="flex:1" name="label" placeholder="Label, e.g. Find on YouTube" bind:value={row.label} />
				<input class="input" style="flex:2" name="url" placeholder={'https://www.youtube.com/results?search_query={name}'} bind:value={row.url} />
				<button type="button" class="icon-btn" aria-label="Remove" onclick={() => (rows = rows.filter((_, j) => j !== i))}><Icon name="x" size={16} /></button>
			</div>
		{/each}
		<div class="row">
			<button type="button" class="btn sm ghost" onclick={() => (rows = [...rows, { label: '', url: '' }])}><Icon name="plus" size={16} /> Add a link</button>
			<button class="btn sm solid">Save actions</button>
			{#if form?.actionsSaved}<span class="small muted">Saved.</span>{/if}
			{#if form?.actionsError}<span class="small err">{form.actionsError}</span>{/if}
		</div>
	</form>
</section>
