<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import { formatQuantity } from '$lib/format';

	let { data, form } = $props();
	let editing = $state<string | null>(null);
	let tab = $state<'stock' | 'ideas'>('stock');
	let withText = $state(data.extra.join(', '));
	const today = new Date().toISOString().slice(0, 10);
	const soon = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
	const groups = $derived.by(() => {
		const m = new Map<string, typeof data.items>();
		for (const i of data.items) m.set(i.location ?? 'Unsorted', [...(m.get(i.location ?? 'Unsorted') ?? []), i]);
		return [...m.entries()];
	});
	const low = (i: (typeof data.items)[number]) => i.quantity === 0 || (i.minimum_quantity != null && (i.quantity ?? 0) < i.minimum_quantity);
	const lowCount = $derived(data.items.filter(low).length);
</script>

<svelte:head><title>Pantry · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:22px;max-width:900px">
	<div class="spread" style="flex-wrap:wrap">
		<h1>Pantry</h1>
		<div class="seg">
			<button class:on={tab === 'stock'} onclick={() => (tab = 'stock')}>In stock · {data.items.length}</button>
			<button class:on={tab === 'ideas'} onclick={() => (tab = 'ideas')}>What can I make?</button>
		</div>
	</div>

	{#if tab === 'stock'}
		<form method="POST" action="?/add" use:enhance class="adder card">
			<input class="grow-in serif" name="text" placeholder="Add: 500 g rice, 6 eggs, saffron…" required aria-label="Item" />
			<input class="input loc" name="location" list="locs" placeholder="Where?" aria-label="Location" />
			<datalist id="locs">{#each ['Fridge', 'Freezer', 'Pantry', 'Spice rack', ...data.locations] as l}<option value={l}></option>{/each}</datalist>
			<input class="input loc" type="date" name="expires" aria-label="Use by" title="Use by" />
			<button class="btn solid sm">Add</button>
		</form>

		{#if lowCount}
			<form method="POST" action="?/restock" use:enhance class="lowbar">
				<span><b>{lowCount}</b> running low or out.</span>
				{#if data.lists.length > 1}<select class="select" name="list" style="width:auto;min-height:32px;padding:2px 8px">{#each data.lists as l}<option value={l.id}>{l.name}</option>{/each}</select>{/if}
				<button class="btn sm"><Icon name="cart" size={16} /> Add to shopping list</button>
			</form>
		{/if}
		{#if form?.restocked != null}<p class="muted small">Added to <a href="/lists/{form.listId}">your list</a>.</p>{/if}

		{#each groups as [loc, items] (loc)}
			<section class="stack" style="gap:2px">
				<h3 class="eyebrow">{loc}</h3>
				<ul>
					{#each items as i (i.id)}
						<li class:low={low(i)}>
							{#if editing === i.id}
								<form method="POST" action="?/save" use:enhance={() => async ({ update }) => { editing = null; await update(); }} class="edit">
									<input type="hidden" name="id" value={i.id} />
									<input class="input" name="food" value={i.food} aria-label="Food" />
									<input class="input n" name="quantity" type="number" step="any" value={i.quantity} placeholder="Qty" aria-label="Quantity" />
									<input class="input n" name="unit" value={i.unit} placeholder="Unit" aria-label="Unit" />
									<input class="input n" name="minimum" type="number" step="any" value={i.minimum_quantity} placeholder="Min" title="Restock below" aria-label="Minimum" />
									<input class="input" name="location" value={i.location} list="locs" placeholder="Where?" aria-label="Location" />
									<input class="input" name="expires" type="date" value={i.expires_on} aria-label="Use by" />
									<input class="input" name="note" value={i.note} placeholder="Note" aria-label="Note" />
									<button class="btn sm solid">Save</button>
								</form>
							{:else}
								<button class="nm serif" onclick={() => (editing = i.id)}>{i.food}{#if i.note}<span class="muted small">, {i.note}</span>{/if}</button>
								{#if i.expires_on}<span class="exp small" class:past={i.expires_on < today} class:soon={i.expires_on >= today && i.expires_on <= soon}>use by {new Date(i.expires_on + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>{/if}
								<span class="amt">{i.quantity === 0 ? 'out' : [formatQuantity(i.quantity), i.unit].filter(Boolean).join(' ')}</span>
								{#if i.quantity}<form method="POST" action="?/use" use:enhance><input type="hidden" name="id" value={i.id} /><button class="icon-btn sm" title="Used one" aria-label="Use one {i.food}"><Icon name="minus" size={14} /></button></form>{/if}
								<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={i.id} /><button class="icon-btn sm" aria-label="Remove {i.food}"><Icon name="x" size={14} /></button></form>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="muted" style="text-align:center;padding:30px">Track what’s in the cupboards. Ladlewell skips these when building shopping lists, and suggests what you can cook.</p>
		{/each}
	{:else}
		<form class="row" style="flex-wrap:nowrap" onsubmit={(e) => { e.preventDefault(); goto(`?with=${encodeURIComponent(withText)}`, { keepFocus: true, noScroll: true }); }}>
			<input class="input" bind:value={withText} placeholder="Plus anything not in the pantry: chicken, lemons…" aria-label="Extra ingredients" />
			<button class="btn">Find</button>
		</form>
		<p class="muted small">Recipes you can make with what you have, fewest missing ingredients first. Salt, pepper, oil and water are assumed.</p>
		<div class="ideas">
			{#each data.ideas as r (r.slug)}
				<a class="idea card" href="/r/{r.slug}">
					<span class="thumb"><Plate src={r.image} /></span>
					<span class="stack" style="gap:4px">
						<span class="serif nm2">{r.name}</span>
						<span class="small">{#if r.missing.length}<span class="muted">Missing:</span> {r.missing.join(', ')}{:else}<b>You have everything</b>{/if}</span>
					</span>
				</a>
			{:else}
				<p class="muted">No close matches yet. Add more to your pantry, or type a few ingredients above.</p>
			{/each}
		</div>
	{/if}
</div>

<style>
	.seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 12px; border: 1px solid var(--line); }
	.seg button { border: 0; background: none; padding: 8px 14px; border-radius: 9px; cursor: pointer; color: var(--muted); }
	.seg button.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow); }
	.adder { display: flex; gap: 8px; align-items: center; padding: 8px 8px 8px 18px; flex-wrap: wrap; }
	.grow-in { flex: 1; min-width: 180px; border: 0; background: none; outline: none; font-size: 17px; height: 44px; }
	.loc { width: 150px; min-height: 38px; padding: 6px 10px; }
	.lowbar { display: flex; gap: 10px; align-items: center; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--ember-soft); background: color-mix(in srgb, var(--ember) 8%, transparent); flex-wrap: wrap; }
	.lowbar span { flex: 1; }
	ul { list-style: none; padding: 0; margin: 0; }
	li { display: flex; align-items: center; gap: 10px; padding: 8px 2px; border-bottom: 1px dotted var(--line-strong); }
	li.low .amt { color: var(--ember); }
	.nm { flex: 1; text-align: left; border: 0; background: none; cursor: pointer; font-size: 17px; padding: 0; }
	.amt { font-variant-numeric: tabular-nums; }
	.exp { color: var(--muted); }
	.exp.soon { color: var(--ember); }
	.exp.past { color: var(--danger); font-weight: 600; }
	.icon-btn.sm { width: 30px; height: 30px; }
	.edit { display: flex; flex-wrap: wrap; gap: 6px; width: 100%; }
	.edit .input { width: auto; flex: 1 1 120px; min-height: 38px; padding: 6px 10px; }
	.edit .n { flex: 0 1 80px; }
	.ideas { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
	.idea { display: flex; gap: 14px; align-items: center; padding: 12px; text-decoration: none; }
	.thumb { width: 64px; flex: none; }
	.nm2 { font-size: 17px; }
</style>
