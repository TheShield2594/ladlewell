<script lang="ts">
	import { onMount } from 'svelte';
	import { t } from '$lib/i18n';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import { formatQuantity, unitFor, foodFor, ingredientText } from '$lib/format';
	import { parseIngredient } from '$lib/parse';
	import type { ListOp } from '$lib/types';

	let { data, form } = $props();
	type Item = (typeof data.items)[number];
	let items = $state<Item[]>([]);
	$effect(() => { items = data.items.map((i) => ({ ...i })); });
	let text = $state('');
	let online = $state(true);
	let pending = $state(0);
	const KEY = $derived(`ladlewell:queue:${data.list.id}`);

	const groups = $derived.by(() => {
		const open = items.filter((i) => !i.checked);
		const by = new Map<string, Item[]>();
		for (const i of [...open].sort((a, b) => a.position - b.position)) by.set(i.aisle ?? 'Other', [...(by.get(i.aisle ?? 'Other') ?? []), i]);
		return [...by.entries()].sort((a, b) => aisleRank(a[0], b[0]));
	});
	/** The list's store order first, then the rest A–Z, with "Other" last. */
	function aisleRank(a: string, b: string) {
		if (a === 'Other' || b === 'Other') return a === b ? 0 : a === 'Other' ? 1 : -1;
		const at = (x: string) => { const n = data.order.findIndex((o) => o.toLowerCase() === x.toLowerCase()); return n < 0 ? Infinity : n; };
		return at(a) - at(b) || a.localeCompare(b);
	}
	const colorOf = (aisle: string) => Object.entries(data.colors).find(([k]) => k.toLowerCase() === aisle.toLowerCase())?.[1] ?? null;

	// Store order: drag the aisles (or use the arrows) into the order you walk the shop.
	let ordering = $state(false);
	let order = $state<string[]>([]);
	function startOrdering() {
		const used = new Set(items.map((i) => i.aisle).filter(Boolean) as string[]);
		order = [...new Set([...data.order, ...data.aisles.filter((a) => used.has(a) || data.order.includes(a)), ...used, ...data.aisles])].sort(aisleRank);
		ordering = true;
	}
	function shift(n: number, dir: number) {
		const to = n + dir;
		if (to < 0 || to >= order.length) return;
		const next = [...order];
		[next[n], next[to]] = [next[to], next[n]];
		order = next;
	}
	let dragAisle = $state<number | null>(null);
	const done = $derived(items.filter((i) => i.checked));

	function queue(op: ListOp) {
		const q = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		q.push(op);
		localStorage.setItem(KEY, JSON.stringify(q));
		pending = q.length;
		flush();
	}
	let flushing = false;
	async function flush() {
		if (flushing) return;
		const q = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		if (!q.length) return;
		flushing = true;
		try {
			const res = await fetch(`/api/lists/${data.list.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) });
			if (res.ok) {
				const rest = JSON.parse(localStorage.getItem(KEY) ?? '[]').slice(q.length);
				localStorage.setItem(KEY, JSON.stringify(rest));
				pending = rest.length;
				online = true;
				// Once everything is saved, reload so names, plurals and aisles come from the records.
				if (!rest.length) await invalidateAll();
			}
		} catch {
			online = false;
		} finally {
			flushing = false;
		}
	}
	onMount(() => {
		pending = JSON.parse(localStorage.getItem(KEY) ?? '[]').length;
		flush();
		const on = () => { online = true; flush(); };
		const off = () => (online = false);
		addEventListener('online', on);
		addEventListener('offline', off);
		const timer = setInterval(flush, 15000);
		return () => { removeEventListener('online', on); removeEventListener('offline', off); clearInterval(timer); };
	});

	function toggle(i: Item) {
		i.checked = i.checked ? 0 : 1;
		navigator.vibrate?.(8);
		queue({ op: 'check', id: i.id, checked: !!i.checked });
	}
	function remove(i: Item) {
		items = items.filter((x) => x !== i);
		queue({ op: 'delete', id: i.id });
	}
	function add(e: SubmitEvent) {
		e.preventDefault();
		for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
			const id = crypto.randomUUID();
			const p = parseIngredient(line);
			items.push({
				id, list_id: data.list.id, checked: 0, quantity: p.food ? (p.quantity ?? null) : null, unit: p.food ? (p.unit ?? null) : null, food: p.food ?? line,
				note: p.food ? (p.note ?? null) : null, aisle: null, position: 9999, recipe_id: null, from_recipe: 0, recipe_name: null, recipe_slug: null
			});
			queue({ op: 'add', id, text: line });
		}
		text = '';
	}
	let editing = $state<string | null>(null);
	let editText = $state('');
	let editAisle = $state('');
	let remember = $state(true);
	function startEdit(i: Item) {
		editing = i.id;
		editText = ingredientText({ quantity: i.quantity, unit: i.unit, food: i.food, note: i.note });
		editAisle = i.aisle ?? '';
	}
	function saveEdit(i: Item) {
		const txt = editText.trim();
		if (txt && txt !== ingredientText({ quantity: i.quantity, unit: i.unit, food: i.food, note: i.note })) {
			const p = parseIngredient(txt);
			// The food or unit may have changed, so its display details wait for the server's copy.
			Object.assign(i, { quantity: p.food ? p.quantity : null, unit: p.food ? p.unit : null, food: p.food ?? txt, note: p.food ? p.note : null, meta: undefined });
			queue({ op: 'edit', id: i.id, text: txt });
		}
		if ((editAisle.trim() || null) !== (i.aisle ?? null)) {
			i.aisle = editAisle.trim() || null;
			queue({ op: 'aisle', id: i.id, aisle: i.aisle, remember });
		}
		editing = null;
	}
	/** Reorder within an aisle: by drag on desktop, by the arrows while editing on phones. */
	function move(i: Item, target: Item | null, dir = 0) {
		const open = groups.find(([a]) => a === (i.aisle ?? 'Other'))?.[1] ?? [];
		const order = open.filter((x) => x !== i);
		let at = target ? order.indexOf(target) : open.indexOf(i) + dir;
		at = Math.max(0, Math.min(order.length, at));
		order.splice(at, 0, i);
		order.forEach((x, n) => (x.position = n));
		items = [...items].sort((a, b) => a.position - b.position);
		queue({ op: 'order', ids: order.map((x) => x.id) });
	}
	let dragItem: Item | null = null;
	const amount = (i: Item) => [formatQuantity(i.quantity, i.meta?.fraction ?? true), unitFor(i.unit, i.quantity, i.meta)].filter(Boolean).join(' ');
</script>

<svelte:head><title>{data.list.name} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:20px;max-width:760px">
	<div class="spread">
		<a class="icon-btn" href="/lists" aria-label={t('All lists')}><Icon name="back" size={22} /></a>
		<form method="POST" action="?/rename" use:enhance class="title-form">
			<input class="title serif" name="name" value={data.list.name} aria-label={t('List name')} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
		</form>
		<span class="status small" class:off={!online}>{!online ? t('Offline · {n} saved', { n: pending }) : pending ? t('Syncing…') : ''}</span>
	</div>

	{#if data.recipes.length}
		<section class="recipes" aria-label={t('Recipes on this list')}>
			{#each data.recipes as rcp (rcp.id)}
				<span class="rchip">
					<a href="/r/{rcp.slug}">{rcp.name}</a>{#if rcp.scale !== 1}<span class="muted small"> ×{formatQuantity(rcp.scale)}</span>{/if}
					<form method="POST" action="?/removeRecipe" use:enhance={({ cancel }) => { if (!confirm(t('Take {name} off this list? Only the amounts it added are removed.', { name: rcp.name }))) cancel(); }}>
						<input type="hidden" name="recipe" value={rcp.id} />
						<button class="icon-btn x" aria-label={t('Take {name} off this list', { name: rcp.name })}><Icon name="x" size={13} /></button>
					</form>
				</span>
			{/each}
		</section>
	{/if}

	<datalist id="aisle-list">{#each data.aisles as a}<option value={a}></option>{/each}</datalist>
	<form class="adder" onsubmit={add}>
		<Icon name="plus" />
		<input bind:value={text} placeholder={t('Add item, e.g. 2 lemons')} aria-label={t('Add item')} />
		<button class="btn sm solid" disabled={!text.trim()}>{t('Add')}</button>
	</form>

	{#if ordering}
		<form class="card order stack" method="POST" action="?/order" use:enhance={() => async ({ update }) => { ordering = false; await update(); }}>
			<div class="spread"><b class="serif">{t('Store order')}</b><span class="small muted">{t('Drag aisles into the order you walk the shop.')}</span></div>
			<input type="hidden" name="order" value={JSON.stringify(order)} />
			<ol>
				{#each order as a, n (a)}
					<li draggable="true" ondragstart={() => (dragAisle = n)} ondragover={(e) => e.preventDefault()}
						ondrop={() => { if (dragAisle != null && dragAisle !== n) { const next = [...order]; const [m] = next.splice(dragAisle, 1); next.splice(n, 0, m); order = next; } dragAisle = null; }}>
						<span class="swatch" style:background={colorOf(a)} aria-hidden="true"></span>
						<span class="grow">{a}</span>
						<button type="button" class="icon-btn" onclick={() => shift(n, -1)} disabled={n === 0} aria-label={t('Move {name} up', { name: a })}><span class="rot"><Icon name="back" size={16} /></span></button>
						<button type="button" class="icon-btn" onclick={() => shift(n, 1)} disabled={n === order.length - 1} aria-label={t('Move {name} down', { name: a })}><span class="rot"><Icon name="next" size={16} /></span></button>
					</li>
				{/each}
			</ol>
			<div class="row"><button class="btn sm solid">{t('Save')}</button><button type="button" class="btn sm ghost" onclick={() => (ordering = false)}>{t('Cancel')}</button></div>
		</form>
	{:else if groups.length > 1}
		<button class="btn sm ghost order-btn" onclick={startOrdering}>{t('Store order')}</button>
	{/if}

	{#each groups as [aisle, list] (aisle)}
		<section class="stack" style="gap:2px">
			<h3 class="eyebrow aisle-h"><span class="swatch" style:background={aisle === 'Other' ? null : colorOf(aisle)} aria-hidden="true"></span>{aisle === 'Other' ? t('Other') : aisle}</h3>
			<ul>
				{#each list as i (i.id)}
					{#if editing === i.id}
						<li class="editing">
							<form class="stack" style="gap:8px;flex:1" onsubmit={(e) => { e.preventDefault(); saveEdit(i); }}>
								<input class="input" bind:value={editText} aria-label={t('Item')} />
								<div class="row" style="gap:8px">
									<input class="input aisle-in" list="aisle-list" bind:value={editAisle} placeholder={t('Aisle')} aria-label={t('Aisle')} />
									<label class="row small"><input type="checkbox" bind:checked={remember} /> {t('Always put {food} here', { food: i.food })}</label>
								</div>
								<div class="row" style="gap:6px">
									<button class="btn sm solid">{t('Save')}</button>
									<button type="button" class="btn sm ghost" onclick={() => (editing = null)}>{t('Cancel')}</button>
									<span class="grow"></span>
									<button type="button" class="icon-btn" onclick={() => move(i, null, -1)} aria-label={t('Move up')}><span class="rot"><Icon name="back" size={16} /></span></button>
									<button type="button" class="icon-btn" onclick={() => move(i, null, 1)} aria-label={t('Move down')}><span class="rot"><Icon name="next" size={16} /></span></button>
								</div>
							</form>
						</li>
					{:else}
						<li draggable="true" ondragstart={() => (dragItem = i)} ondragover={(e) => e.preventDefault()}
							ondrop={() => { if (dragItem && dragItem !== i && (dragItem.aisle ?? 'Other') === aisle) move(dragItem, i); dragItem = null; }}>
							<button class="tick" onclick={() => toggle(i)} aria-label={t('Got {food}', { food: i.food })}></button>
							<button class="what serif plain" onclick={() => startEdit(i)} title={t('Edit')}>{foodFor(i.food, i.quantity, i.meta)}{#if i.note}<span class="muted small">, {i.note}</span>{/if}</button>
							{#if i.recipe_name}<a class="from small muted" href="/r/{i.recipe_slug}">{i.recipe_name}</a>{/if}
							<span class="amt">{amount(i)}</span>
							<button class="icon-btn x" onclick={() => remove(i)} aria-label={t('Remove {food}', { food: i.food })}><Icon name="x" size={14} /></button>
						</li>
					{/if}
				{/each}
			</ul>
		</section>
	{:else}
		{#if !done.length}<p class="muted empty">{t('Nothing on the list. Add items above, or send a recipe here from its page.')}</p>{/if}
	{/each}

	{#if done.length}
		<section class="stack" style="gap:8px">
			<div class="spread" style="flex-wrap:wrap">
				<h3 class="eyebrow">{t('In the basket')} · {done.length}</h3>
				<div class="row" style="gap:6px">
					<form method="POST" action="?/putAway" use:enhance={() => async () => { localStorage.removeItem(KEY); await invalidateAll(); }}><button class="btn sm" title={t('Add checked items to your pantry')}><Icon name="jar" size={16} /> {t('Put away')}</button></form>
					<form method="POST" action="?/clear" use:enhance><button class="btn sm ghost">{t('Clear')}</button></form>
				</div>
			</div>
			<ul class="done">
				{#each done as i (i.id)}
					<li><button class="tick on" onclick={() => toggle(i)} aria-label={t('Put {food} back', { food: i.food })}><Icon name="check" size={13} stroke={2.4} /></button><span class="what serif">{i.food}</span><span class="amt">{amount(i)}</span></li>
				{/each}
			</ul>
		</section>
	{/if}
	{#if form?.putAway != null}<p class="muted small">{t('{n} items added to your', { n: form.putAway })} <a href="/pantry">{t('pantry')}</a>.</p>{/if}
</div>

<style>
	.title-form { flex: 1; }
	.title { width: 100%; border: 0; background: none; font-size: clamp(26px, 4vw, 36px); outline: none; text-align: center; }
	.status { min-width: 40px; color: var(--muted); }
	.status.off { color: var(--ember); }
	.adder { display: flex; align-items: center; gap: 10px; padding: 0 8px 0 16px; height: 54px; border-radius: 14px; background: var(--surface); box-shadow: var(--shadow); }
	.adder input { flex: 1; border: 0; background: none; outline: none; font-size: 17px; font-family: var(--serif); }
	ul { list-style: none; padding: 0; margin: 0; }
	li { display: flex; align-items: center; gap: 12px; padding: 10px 2px; border-bottom: 1px dotted var(--line-strong); }
	.what { flex: 1; font-size: 17px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
	.from { font-family: var(--sans); text-decoration: none; }
	.plain { border: 0; background: none; padding: 0; text-align: left; cursor: text; color: inherit; }
	.editing { padding: 12px 2px; }
	.rot { display: grid; transform: rotate(90deg); }
	.aisle-in { width: 180px; min-height: 36px; }
	li[draggable='true'] { cursor: grab; }
	.amt { font-variant-numeric: tabular-nums; color: var(--ink-2); }
	.tick { width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--line-strong); background: none; cursor: pointer; flex: none; display: grid; place-items: center; color: var(--surface); }
	.tick.on { background: var(--text); border-color: var(--text); }
	.done .what, .done .amt { color: var(--ink-4); text-decoration: line-through; }
	.x { width: 28px; height: 28px; opacity: 0.5; }
	li:hover .x { opacity: 1; }
	.empty { text-align: center; padding: 40px 0; }
	.recipes { display: flex; flex-wrap: wrap; gap: 6px; }
	.rchip { display: inline-flex; align-items: center; gap: 2px; padding: 2px 2px 2px 12px; border-radius: 999px; border: 1px solid var(--line); font-size: 14px; }
	.rchip a { text-decoration: none; }
	.rchip form { display: contents; }
	.swatch { width: 10px; height: 10px; border-radius: 50%; flex: none; background: var(--line-strong); display: inline-block; }
	.aisle-h { display: flex; align-items: center; gap: 8px; }
	.order-btn { justify-self: end; align-self: flex-end; }
	.order { padding: 16px; gap: 10px; }
	.order ol { list-style: none; margin: 0; padding: 0; }
	.order li { cursor: grab; padding: 6px 2px; }
	.order .grow { flex: 1; }
</style>
