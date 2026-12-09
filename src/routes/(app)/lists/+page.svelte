<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	let { data } = $props();
</script>

<svelte:head><title>Shopping · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:24px;max-width:760px">
	<h1>Shopping lists</h1>
	<ul class="lists">
		{#each data.lists as l (l.id)}
			<li class="card">
				<a href="/lists/{l.id}" class="nm"><span class="serif">{l.name}</span><span class="muted small">{l.open ? `${l.open} to get` : l.total ? 'All done' : 'Empty'}</span></a>
				<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm(`Delete “${l.name}”?`)) cancel(); }}>
					<input type="hidden" name="id" value={l.id} /><button class="icon-btn" aria-label="Delete {l.name}"><Icon name="trash" size={18} /></button>
				</form>
			</li>
		{:else}
			<li class="muted">No lists yet. Make one, or add a recipe’s ingredients from its page.</li>
		{/each}
	</ul>
	<form method="POST" action="?/create" use:enhance class="row" style="flex-wrap:nowrap">
		<input class="input" name="name" placeholder="New list, e.g. Weekly shop" required aria-label="List name" />
		<button class="btn solid"><Icon name="plus" size={18} /> Create</button>
	</form>
</div>

<style>
	.lists { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
	.lists li.card { display: flex; align-items: center; padding: 6px 10px 6px 20px; }
	.nm { flex: 1; display: grid; text-decoration: none; padding: 10px 0; }
	.nm .serif { font-size: 20px; }
</style>
