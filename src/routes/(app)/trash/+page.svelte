<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import { t, tn, locale } from '$lib/i18n';

	let { data, form } = $props();
	const done = $derived(form as { restored?: number; purged?: number } | null);
	const mine = $derived(data.items.filter((r) => r.canEdit));
	const when = (at: string) => new Date(at.replace(' ', 'T') + 'Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
</script>

<svelte:head><title>{t('Trash')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:22px;max-width:860px">
	<div class="stack" style="gap:6px">
		<h1>{t('Trash')}</h1>
		<p class="muted">{t('Deleted recipes wait here for {n} days, with their photos, ratings and journal, then are deleted for good.', { n: data.days })}</p>
	</div>

	{#if mine.length > 1}
		<div class="row" style="gap:8px">
			<form method="POST" action="?/restore" use:enhance>
				<input type="hidden" name="all" value="1" /><button class="btn sm">{t('Restore all')}</button>
			</form>
			<form method="POST" action="?/purge" use:enhance={({ cancel }) => { if (!confirm(tn('Delete {n} recipe for good? This can’t be undone.', 'Delete {n} recipes for good? This can’t be undone.', mine.length))) cancel(); }}>
				<input type="hidden" name="all" value="1" /><button class="btn sm danger">{t('Empty the trash')}</button>
			</form>
		</div>
	{/if}

	{#if done?.restored}<p class="small" role="status">{tn('Restored {n} recipe.', 'Restored {n} recipes.', done.restored)}</p>{/if}
	{#if done?.purged}<p class="small" role="status">{tn('Deleted {n} recipe for good.', 'Deleted {n} recipes for good.', done.purged)}</p>{/if}

	{#if data.items.length}
		<ul class="list">
			{#each data.items as r (r.id)}
				<li class="item">
					<div class="thumb"><Plate src={r.image} small /></div>
					<div class="stack body">
						<span class="serif rname">{r.name}</span>
						<span class="small muted">
							{r.deletedBy ? t('Deleted by {name} on {date}', { name: r.deletedBy, date: when(r.deletedAt) }) : t('Deleted on {date}', { date: when(r.deletedAt) })}
							· {r.daysLeft ? tn('{n} day left', '{n} days left', r.daysLeft) : t('Goes today')}
						</span>
					</div>
					{#if r.canEdit}
						<div class="row tools">
							<form method="POST" action="?/restore" use:enhance>
								<input type="hidden" name="id" value={r.id} />
								<button class="btn sm"><Icon name="reset" size={15} /> {t('Restore')}</button>
							</form>
							<form method="POST" action="?/purge" use:enhance={({ cancel }) => { if (!confirm(t('Delete “{name}” for good? This can’t be undone.', { name: r.name }))) cancel(); }}>
								<input type="hidden" name="id" value={r.id} />
								<button class="icon-btn" aria-label={t('Delete for good')} title={t('Delete for good')}><Icon name="trash" size={16} /></button>
							</form>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted empty">{t('The trash is empty.')}</p>
	{/if}
</div>

<style>
	.list { list-style: none; margin: 0; padding: 0; }
	.item { display: flex; gap: 12px; align-items: center; padding: 12px 0; }
	.item + .item { border-top: 1px dotted var(--line-strong); }
	.thumb { width: 52px; flex: none; }
	.body { flex: 1; gap: 2px; min-width: 0; }
	.rname { font-size: 17px; }
	.tools { gap: 4px; flex: none; }
	.empty { text-align: center; padding: 30px; }
</style>
