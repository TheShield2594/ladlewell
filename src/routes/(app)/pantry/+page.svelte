<script lang="ts">
	import { t, locale } from '$lib/i18n';
	import { enhance } from '$lib/enhance.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { onReturn } from '$lib/pwa.svelte';
	import { localToday } from '$lib/today.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import UndoToast from '$lib/components/UndoToast.svelte';
	import { formatQuantity } from '$lib/format';
	import { soonUntil } from '$lib/expiry';

	let { data, form } = $props();
	let editing = $state<string | null>(null);
	onMount(() => onReturn(() => { if (!editing) void invalidateAll(); }));
	/** Leave an item's editor as it was, with focus back on the item. */
	async function stopEditing(id: string) {
		editing = null;
		await tick();
		document.getElementById(`item-${id}`)?.focus();
	}
	let tab = $state<'stock' | 'ideas'>('stock');
	let withText = $state(data.extra.join(', '));
	const clock = localToday(untrack(() => data.today));
	const today = $derived(clock.value);
	const soon = $derived(soonUntil(today));
	const day = (date: string) => new Date(date + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
	const groups = $derived.by(() => {
		const m = new Map<string, typeof data.items>();
		for (const i of data.items) m.set(i.location ?? 'Unsorted', [...(m.get(i.location ?? 'Unsorted') ?? []), i]);
		return [...m.entries()];
	});
	const low = (i: (typeof data.items)[number]) => i.quantity === 0 || (i.minimum_quantity != null && (i.quantity ?? 0) < i.minimum_quantity);
	const lowCount = $derived(data.items.filter(low).length);
</script>

<svelte:window onkeydown={(e) => { if (editing && e.key === 'Escape' && !e.isComposing && (e.target as Element).closest?.('.edit')) void stopEditing(editing); }} />

<svelte:head><title>{t('Pantry')} · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:22px;max-width:900px">
	<div class="spread" style="flex-wrap:wrap">
		<h1>{t('Pantry')}</h1>
		<div class="seg" role="group" aria-label={t('Pantry')}>
			<button class:on={tab === 'stock'} aria-pressed={tab === 'stock'} onclick={() => (tab = 'stock')}>{t('In stock')} · {data.items.length}</button>
			<button class:on={tab === 'ideas'} aria-pressed={tab === 'ideas'} onclick={() => (tab = 'ideas')}>{t('What can I make?')}</button>
		</div>
	</div>

	{#if tab === 'stock'}
		<form method="POST" action="?/add" use:enhance class="adder card boxed">
			<input class="grow-in serif" name="text" enterkeyhint="done" autocomplete="off" placeholder={t('Add: 500 g rice, 6 eggs, saffron…')} required aria-label={t('Item')} />
			<input class="input loc" name="location" list="locs" placeholder={t('Where?')} aria-label={t('Location')} />
			<datalist id="locs">{#each [t('Fridge'), t('Freezer'), t('Pantry'), t('Spice rack'), ...data.locations] as l}<option value={l}></option>{/each}</datalist>
			<label class="useby"><span class="small muted">{t('Use by')}</span><input class="input loc" type="date" name="expires" title={t('Use by')} /></label>
			<button class="btn solid sm">{t('Add')}</button>
		</form>

		{#if lowCount}
			<form method="POST" action="?/restock" use:enhance class="lowbar">
				<span><b>{lowCount}</b> {t('running low or out.')}</span>
				{#if data.lists.length > 1}<select class="select" name="list" aria-label={t('Shopping list')} style="width:auto;min-height:32px;padding:2px 8px">{#each data.lists as l}<option value={l.id}>{l.name}</option>{/each}</select>{/if}
				<button class="btn sm"><Icon name="cart" size={16} /> {t('Add to shopping list')}</button>
			</form>
		{/if}
		{#if form?.restocked != null}<p class="muted small" role="status">{t('Added to')} <a href="/lists/{form.listId}">{t('your list')}</a>.</p>{/if}

		{#each groups as [loc, items] (loc)}
			<section class="stack" style="gap:2px">
				<h2 class="eyebrow">{loc === 'Unsorted' ? t('Unsorted') : loc}</h2>
				<ul>
					{#each items as i (i.id)}
						<li class:low={low(i)}>
							{#if editing === i.id}
								<form method="POST" action="?/save" use:enhance={() => async ({ result, update }) => { if (result.type === 'success') editing = null; await update(); }} class="edit">
									<input type="hidden" name="id" value={i.id} />
									<input class="input" name="food" value={i.food} aria-label={t('Food')} />
									<input class="input n" name="quantity" type="number" step="any" value={i.quantity} placeholder={t('Qty')} aria-label={t('Quantity')} />
									<input class="input n" name="unit" value={i.unit} placeholder={t('Unit')} aria-label={t('Unit')} />
									<input class="input n" name="minimum" type="number" step="any" value={i.minimum_quantity} placeholder={t('Min')} title={t('Restock below')} aria-label={t('Minimum')} />
									<input class="input" name="location" value={i.location} list="locs" placeholder={t('Where?')} aria-label={t('Location')} />
									<input class="input" name="expires" type="date" value={i.expires_on} aria-label={t('Use by')} />
									<input class="input" name="note" value={i.note} placeholder={t('Note')} aria-label={t('Note')} />
									<button class="btn sm solid">{t('Save')}</button>
									<button type="button" class="btn sm ghost" onclick={() => stopEditing(i.id)}>{t('Cancel')}</button>
								</form>
							{:else}
								<button class="nm serif" id="item-{i.id}" onclick={() => (editing = i.id)}>{i.food}{#if i.note}<span class="muted small">, {i.note}</span>{/if}</button>
								{#if i.expires_on}<span class="exp small" class:past={i.expires_on < today} class:soon={i.expires_on >= today && i.expires_on <= soon}>{t('use by {date}', { date: day(i.expires_on) })}</span>{/if}
								<span class="amt">{i.quantity === 0 ? t('out') : [formatQuantity(i.quantity), i.unit].filter(Boolean).join(' ')}</span>
								{#if i.quantity}<form method="POST" action="?/use" use:enhance><input type="hidden" name="id" value={i.id} /><button class="icon-btn sm" title={t('Used one')} aria-label={t('Use one {food}', { food: i.food })}><Icon name="minus" size={14} /></button></form>{/if}
								<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={i.id} /><button class="icon-btn sm x" aria-label={t('Remove {food}', { food: i.food })}><Icon name="x" size={14} /></button></form>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="muted" style="text-align:center;padding:30px">{t('Track what’s in the cupboards. Ladlewell skips these when building shopping lists, and suggests what you can cook.')}</p>
		{/each}
	{:else}
		<form class="row" style="flex-wrap:nowrap" onsubmit={(e) => { e.preventDefault(); goto(`?with=${encodeURIComponent(withText)}`, { keepFocus: true, noScroll: true }); }}>
			<input class="input" bind:value={withText} placeholder={t('Plus anything not in the pantry: chicken, lemons…')} aria-label={t('Extra ingredients')} />
			<button class="btn">{t('Find')}</button>
		</form>
		<p class="muted small">{t('Recipes you can make with what you have, fewest missing ingredients first. Salt, pepper, oil and water are assumed.')}</p>
		{#if data.allTools.length}
			<details class="tools card" open={!data.tools.picked}>
				<summary class="small">
					<b>{t('Your tools')}</b>
					<span class="muted">{#if !data.tools.picked}{t('Pick the ones you have, and recipes needing others come last.')}{:else if data.tools.hideMissing}{t('{n} of {total} · recipes needing others are hidden', { n: data.tools.owned.length, total: data.allTools.length })}{:else}{t('{n} of {total} · recipes needing others come last', { n: data.tools.owned.length, total: data.allTools.length })}{/if}</span>
				</summary>
				<form method="POST" action="?/tools" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack" style="gap:10px">
					<div class="toolchips">
						{#each data.allTools as tool (tool.slug)}
							<label class="toolchip"><input type="checkbox" name="tool" value={tool.slug} checked={data.tools.owned.includes(tool.slug)} /> {tool.name}</label>
						{/each}
					</div>
					<label class="row small"><input type="checkbox" name="hideMissing" checked={data.tools.hideMissing} /> {t('Hide recipes that need a tool I don’t have')}</label>
					<div class="row"><button class="btn sm">{t('Save tools')}</button>{#if form?.toolsSaved}<span class="muted small" role="status">{t('Saved.')}</span>{/if}</div>
				</form>
			</details>
		{/if}
		<div class="ideas">
			{#each data.ideas as r (r.slug)}
				<a class="idea card" href="/r/{r.slug}">
					<span class="thumb"><Plate src={r.image} small /></span>
					<span class="stack" style="gap:4px">
						<span class="serif nm2">{r.name}</span>
						<span class="small">{#if r.missing.length}<span class="muted">{t('Missing:')}</span> {r.missing.join(', ')}{:else}<b>{t('You have every ingredient')}</b>{/if}</span>
						{#if r.useUp.length}<span class="small needs">{t('Use up:')} {r.useUp.map((u) => `${u.food} (${day(u.by)})`).join(', ')}</span>{/if}
						{#if r.missingTools.length}<span class="small needs"><Icon name="pot" size={13} /> {t('Needs: {tools}', { tools: r.missingTools.join(', ') })}</span>{/if}
					</span>
				</a>
			{:else}
				<p class="muted">{t('No close matches yet. Add more to your pantry, or type a few ingredients above.')}</p>
			{/each}
		</div>
	{/if}
</div>
{#if form?.removed}<UndoToast removed={form.removed} />{/if}

<style>
	.seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 12px; border: 1px solid var(--line); }
	.seg button { border: 0; background: none; padding: 8px 14px; border-radius: 9px; cursor: pointer; color: var(--muted); }
	.seg button.on { background: var(--surface); color: var(--text); box-shadow: inset 0 0 0 1px var(--field), var(--shadow); }
	.adder { display: flex; gap: 8px; align-items: center; padding: 8px 8px 8px 18px; flex-wrap: wrap; }
	.useby { display: flex; align-items: center; gap: 8px; }
	.grow-in { flex: 1; min-width: 180px; border: 0; background: none; font-size: 17px; height: 44px; }
	.loc { width: 150px; min-height: 38px; padding: 6px 10px; }
	.lowbar { display: flex; gap: 10px; align-items: center; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--ember-soft); background: color-mix(in srgb, var(--ember) 8%, transparent); flex-wrap: wrap; }
	.lowbar > span { flex: 1 1 150px; }
	ul { list-style: none; padding: 0; margin: 0; }
	li { display: flex; align-items: center; gap: 10px; padding: 8px 2px; border-bottom: 1px dotted var(--line-strong); }
	li.low .amt { color: var(--ember-text); font-weight: 600; }
	.nm { flex: 1; text-align: left; border: 0; background: none; cursor: pointer; font-size: 17px; padding: 0; }
	.amt { font-variant-numeric: tabular-nums; }
	.exp { color: var(--muted); }
	.exp.soon { color: var(--ember-text); }
	.exp.past { color: var(--danger); font-weight: 600; }
	.icon-btn.sm { width: 30px; height: 30px; }
	.edit { display: flex; flex-wrap: wrap; gap: 6px; width: 100%; }
	.edit .input { width: auto; flex: 1 1 120px; min-height: 38px; padding: 6px 10px; }
	.edit .n { flex: 0 1 80px; }
	.ideas { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
	.idea { display: flex; gap: 14px; align-items: center; padding: 12px; text-decoration: none; }
	.thumb { width: 64px; flex: none; }
	.nm2 { font-size: 17px; }
	.tools { padding: 12px 14px; }
	.tools summary { cursor: pointer; display: flex; flex-wrap: wrap; gap: 4px 10px; list-style-position: inside; }
	.tools[open] summary { margin-bottom: 12px; }
	.toolchips { display: flex; flex-wrap: wrap; gap: 6px; }
	.toolchip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border: 1px solid var(--line-strong); border-radius: 999px; font-size: 14px; cursor: pointer; }
	.toolchip:has(input:checked) { background: var(--text); color: var(--surface); border-color: var(--text); }
	.toolchip input { position: absolute; opacity: 0; width: 1px; height: 1px; }
	.toolchip:focus-within { outline: 2px solid var(--focus); outline-offset: 2px; }
	.x { color: var(--muted); }
	@media (max-width: 640px) {
		.seg { display: grid; grid-template-columns: auto 1fr; width: 100%; }
		.seg button { min-height: 40px; padding: 8px 10px; }
		.adder { display: grid; grid-template-columns: 1fr 1fr; align-items: end; padding: 6px 14px 14px; border-radius: 20px; }
		.grow-in { grid-column: 1 / -1; padding: 0; }
		.loc { width: 100%; min-height: 44px; min-width: 0; }
		.useby { display: grid; gap: 4px; min-width: 0; }
		.adder .btn { grid-column: 1 / -1; min-height: 44px; }
		/* Name and date stack, so the amount and its buttons keep their own space. */
		li:not(:has(.edit)) { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; gap: 0 4px; min-height: 58px; padding-block: 4px; }
		.nm { grid-column: 1; min-height: 36px; font-size: 18px; }
		li:has(.exp) .nm { align-self: end; }
		/* Without a date the name has both rows, level with the amount. */
		li:not(:has(.exp)) .nm { grid-row: 1 / span 2; }
		.exp { grid-column: 1; grid-row: 2; padding-bottom: 6px; }
		.amt { grid-column: 2; grid-row: 1 / span 2; padding-right: 4px; }
		li > form:not(.edit) { grid-row: 1 / span 2; }
		li > form:last-child:not(.edit) { grid-column: 4; }
		.edit { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); padding-block: 8px; }
		.edit > * { grid-column: span 6; }
		.edit .input { min-height: 44px; width: 100%; }
		.edit .n { grid-column: span 2; }
		.edit [name='location'], .edit [name='expires'] { grid-column: span 3; }
		.edit .btn { min-height: 44px; grid-column: span 3; }
	}
	@media (pointer: coarse) {
		.icon-btn.sm { width: 42px; height: 42px; }
		.toolchip { min-height: 40px; }
	}
	.needs { color: var(--ember-text); display: inline-flex; align-items: center; gap: 4px; }
</style>
