<script lang="ts">
	import { t } from '$lib/i18n';
	import { enhance } from '$lib/enhance.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { onReturn } from '$lib/pwa.svelte';
	let { data } = $props();
	onMount(() => onReturn(() => void invalidateAll()));
</script>

<svelte:head><title>{t('Shopping')} · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:24px;max-width:760px">
	<h1>{t('Shopping lists')}</h1>
	<ul class="lists">
		{#each data.lists as l (l.id)}
			<li class="card">
				<a href="/lists/{l.id}" class="nm"><span class="serif">{l.name}</span><span class="muted small">{l.open ? t('{n} to get', { n: l.open }) : l.total ? t('All done') : t('Empty')}</span></a>
				<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm(t('Delete “{name}”?', { name: l.name }))) cancel(); }}>
					<input type="hidden" name="id" value={l.id} /><button class="icon-btn" aria-label={t('Delete {name}', { name: l.name })}><Icon name="trash" size={18} /></button>
				</form>
			</li>
		{:else}
			<li class="muted">{t('No lists yet. Make one, or add a recipe’s ingredients from its page.')}</li>
		{/each}
	</ul>
	<form method="POST" action="?/create" use:enhance class="row" style="flex-wrap:nowrap">
		<input class="input" name="name" placeholder={t('New list, e.g. Weekly shop')} required aria-label={t('List name')} />
		<button class="btn solid"><Icon name="plus" size={18} /> {t('Create')}</button>
	</form>
</div>

<style>
	.lists { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
	.lists li.card { display: flex; align-items: center; padding: 6px 10px 6px 20px; }
	.nm { flex: 1; display: grid; text-decoration: none; padding: 10px 0; }
	.nm .serif { font-size: 20px; }
</style>
