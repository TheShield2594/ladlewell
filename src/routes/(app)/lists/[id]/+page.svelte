<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { t, tn } from '$lib/i18n';
	import { enhance, failure, formAlert } from '$lib/enhance.svelte';
	import { invalidateAll } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import Toast from '$lib/components/Toast.svelte';
	import { formatQuantity, unitFor, foodFor, ingredientText } from '$lib/format';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { ListOp } from '$lib/types';
	import { offlineQueue } from '$lib/offline-queue';
	import { withOps } from '$lib/list-ops';
	import { randomId } from '$lib/plain-http';
	import { onReturn } from '$lib/pwa.svelte';
	import { goBack } from '$lib/back';
	import { CACHES, pagePath, servesPlainLink } from '$lib/sw-cache';

	let { data, form } = $props();
	type Item = (typeof data.items)[number];
	let items = $state<Item[]>([]);
	let shownList = '';
	let shownAt = 0;
	$effect(() => {
		const { list, items: loaded, loadedAt } = data;
		// Someone in the middle of editing or dragging a row keeps it; this runs again when they're done.
		const held = !!(editing || dragItem);
		// A copy saved for offline can be older than the one already here.
		if (shownList === list.id && (held || loadedAt < shownAt)) return;
		shownList = list.id;
		shownAt = loadedAt;
		// The copy may be older than what was changed here (still unsent, or saved for a weak signal), which stays on screen.
		items = untrack(() => withOps(list.id, loaded, queue.missingFrom(loadedAt)));
	});
	let text = $state('');
	let online = $state(true);
	let pending = $state(0);
	const queue = offlineQueue({
		listId: () => data.list.id,
		user: () => data.user?.id,
		onPending: (n) => (pending = n),
		onOnline: (up) => { online = up; if (!up) void useSaved(); },
		onDrained: () => invalidateAll(),
		// The list is most likely gone; loading it again says so.
		onRefused: async () => {
			formAlert.say(t('Some changes to a shopping list couldn’t be saved. It may have been deleted.'));
			await invalidateAll();
		},
		onGone: () => formAlert.say(t('That can’t be undone any more.'))
	});

	let askedSaved = '';
	/**
	 * Opened without a connection, the page is the last one loaded in full. Moving around the app and changing the
	 * list save only its data, which can be newer, so ask for that once; without a connection the saved copy answers.
	 */
	async function useSaved() {
		const id = data.list.id;
		if (askedSaved === id || !('caches' in window)) return;
		askedSaved = id;
		const keys = await (await caches.open(CACHES.pages)).keys();
		if (id === data.list.id && keys.some((k) => { const url = new URL(k.url); return pagePath(url) === `/lists/${id}` && servesPlainLink(url); })) await invalidateAll();
	}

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

	onMount(() => {
		if (!navigator.onLine) void useSaved();
		queue.flush();
		const on = () => { online = true; queue.flush(); };
		const off = () => (online = false);
		addEventListener('online', on);
		addEventListener('offline', off);
		const timer = setInterval(() => queue.flush(), 15000);
		/** Nothing here that a fresh copy of the list would get in the way of. */
		const idle = () => !queue.size() && !editing && !ordering && !dragItem && !document.activeElement?.closest('.title-form');
		// While the list is open, someone else's ticks and additions show up within a few seconds.
		let asking = false;
		const live = setInterval(async () => {
			if (asking || document.visibilityState === 'hidden' || !navigator.onLine || !idle()) return;
			asking = true;
			try {
				const id = data.list.id;
				const res = await fetch(`/api/lists/${id}/version`, { cache: 'no-store' });
				if (res.ok && (await res.json()).version !== data.version && id === data.list.id && idle()) await invalidateAll();
			} catch { void useSaved(); /* the next one may get through */ } finally { asking = false; }
		}, 4000);
		// Someone else may have shopped or added things meanwhile; never over changes still waiting to be sent.
		const stop = onReturn(() => { if (idle()) void invalidateAll(); });
		return () => { stop(); removeEventListener('online', on); removeEventListener('offline', off); clearInterval(timer); clearInterval(live); };
	});

	/** Show changes at once and send them as soon as there's a connection. */
	function change(...ops: ListOp[]) {
		items = withOps(data.list.id, items, ops);
		queue.enqueue(...ops);
	}
	function toggle(i: Item) {
		navigator.vibrate?.(8);
		change({ op: 'check', id: i.id, checked: !i.checked });
	}
	/**
	 * Put away works on the list the server has, so what was ticked and added here goes first. When that doesn't get
	 * through nothing is put away, and the changes wait to be sent as before.
	 */
	const sendFirst: SubmitFunction = async ({ cancel }) => {
		await queue.flush();
		if (!queue.size()) return;
		cancel();
		formAlert.say(failure({}));
	};
	/** What was deleted last, for Undo. */
	let removed = $state<{ list: string; items: Item[] } | null>(null);
	function remove(gone: Item[]) {
		removed = { list: data.list.id, items: $state.snapshot(gone) as Item[] };
		change(...gone.map((i) => ({ op: 'delete' as const, id: i.id })));
	}
	function undoRemove() {
		if (removed) change(...removed.items.map((i) => ({ op: 'restore' as const, id: i.id, item: $state.snapshot(i) as Item })));
		removed = null;
	}
	function add(e: SubmitEvent) {
		e.preventDefault();
		for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
			change({ op: 'add', id: randomId(), text: line });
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
			change({ op: 'edit', id: i.id, text: txt });
		}
		const aisle = editAisle.trim() || null;
		if (aisle !== (i.aisle ?? null)) change({ op: 'aisle', id: i.id, aisle, remember: remember && data.mayRemember });
		editing = null;
	}
	/** Reorder within an aisle: by drag on desktop, by the arrows while editing on phones. */
	function move(i: Item, target: Item | null, dir = 0) {
		const open = groups.find(([a]) => a === (i.aisle ?? 'Other'))?.[1] ?? [];
		const order = open.filter((x) => x !== i);
		let at = target ? order.indexOf(target) : open.indexOf(i) + dir;
		at = Math.max(0, Math.min(order.length, at));
		order.splice(at, 0, i);
		change({ op: 'order', ids: order.map((x) => x.id) });
	}
	let dragItem: Item | null = null;
	const amount = (i: Item) => [formatQuantity(i.quantity, i.meta?.fraction ?? true), unitFor(i.unit, i.quantity, i.meta)].filter(Boolean).join(' ');
</script>

<svelte:head><title>{data.list.name} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:18px;max-width:760px">
	<h1 class="visually-hidden">{data.list.name}</h1>
	<div class="spread appbar">
		<a class="icon-btn" href="/lists" onclick={goBack} aria-label={t('All lists')}><Icon name="back" size={22} /></a>
		<form method="POST" action="?/rename" use:enhance class="title-form">
			<input class="title serif" name="name" value={data.list.name} aria-label={t('List name')} enterkeyhint="done" autocomplete="off" onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
		</form>
		<span class="status small" role="status" class:off={!online}>{!online ? t('Offline · {n} saved', { n: pending }) : pending ? t('Syncing…') : ''}</span>
	</div>

	{#if data.recipes.length}
		<section class="recipes bleed" aria-label={t('Recipes on this list')}>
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
	<form class="adder boxed" onsubmit={add}>
		<Icon name="plus" />
		<input bind:value={text} placeholder={t('Add item, e.g. 2 lemons')} aria-label={t('Add item')} enterkeyhint="done" autocomplete="off" />
		<button class="btn sm solid" disabled={!text.trim()}>{t('Add')}</button>
	</form>

	{#if ordering}
		<form class="card order stack" method="POST" action="?/order" use:enhance={() => async ({ result, update }) => { if (result.type === 'success') ordering = false; await update(); }}>
			<div class="spread wrap"><b class="serif">{t('Store order')}</b><span class="small muted">{t('Drag aisles into the order you walk the shop.')}</span></div>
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
			<h2 class="eyebrow aisle-h"><span class="swatch" style:background={aisle === 'Other' ? null : colorOf(aisle)} aria-hidden="true"></span>{aisle === 'Other' ? t('Other') : aisle}</h2>
			<ul>
				{#each list as i (i.id)}
					{#if editing === i.id}
						<li class="editing">
							<form class="stack" style="gap:8px;flex:1" onsubmit={(e) => { e.preventDefault(); saveEdit(i); }}>
								<input class="input" bind:value={editText} aria-label={t('Item')} />
								<div class="row" style="gap:8px">
									<input class="input aisle-in" list="aisle-list" bind:value={editAisle} placeholder={t('Aisle')} aria-label={t('Aisle')} />
									{#if data.mayRemember}<label class="row small"><input type="checkbox" bind:checked={remember} /> {t('Always put {food} here', { food: i.food })}</label>{/if}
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
						<li class="item" draggable="true" ondragstart={() => (dragItem = i)} ondragend={() => (dragItem = null)} ondragover={(e) => e.preventDefault()}
							ondrop={() => { if (dragItem && dragItem !== i && (dragItem.aisle ?? 'Other') === aisle) move(dragItem, i); dragItem = null; }}>
							<button class="tick hit" onclick={() => toggle(i)} aria-label={t('Got {food}', { food: i.food })}></button>
							<button class="what serif plain" onclick={() => startEdit(i)} title={t('Edit')}>{foodFor(i.food, i.quantity, i.meta)}{#if i.note}<span class="muted small">, {i.note}</span>{/if}</button>
							{#if i.recipe_name}<a class="from small muted" href="/r/{i.recipe_slug}">{i.recipe_name}</a>{/if}
							<span class="amt">{amount(i)}</span>
							<button class="icon-btn x" onclick={() => remove([i])} aria-label={t('Remove {food}', { food: i.food })}><Icon name="x" size={14} /></button>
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
				<h2 class="eyebrow">{t('In the basket')} · {done.length}</h2>
				<div class="row" style="gap:6px">
					<form method="POST" action="?/putAway" use:enhance={sendFirst}><button class="btn sm" title={t('Add checked items to your pantry')}><Icon name="jar" size={16} /> {t('Put away')}</button></form>
					<button class="btn sm ghost" onclick={() => remove(done)}>{t('Clear')}</button>
				</div>
			</div>
			<ul class="done">
				{#each done as i (i.id)}
					<li><button class="tick on hit" onclick={() => toggle(i)} aria-label={t('Put {food} back', { food: i.food })}><Icon name="check" size={13} stroke={2.4} /></button><span class="what serif">{i.food}</span><span class="amt">{amount(i)}</span></li>
				{/each}
			</ul>
		</section>
	{/if}
	{#if form?.putAway != null}<p class="muted small" role="status">{t('{n} items added to your', { n: form.putAway })} <a href="/pantry">{t('pantry')}</a>.</p>{/if}
</div>
{#if removed && removed.list === data.list.id}
	{@const [first, ...others] = removed.items}
	<Toast onclose={() => (removed = null)}>
		{others.length ? tn('Removed {n} item.', 'Removed {n} items.', removed.items.length) : t('Removed {name}.', { name: first.food })}
		{#snippet action()}<button class="btn sm" onclick={undoRemove}>{t('Undo')}</button>{/snippet}
	</Toast>
{/if}

<style>
	.title-form { flex: 1; min-width: 0; }
	.title { width: 100%; border: 0; background: none; font-size: clamp(26px, 4vw, 36px) !important; border-radius: 10px; text-align: center; text-overflow: ellipsis; }
	.status { min-width: 40px; color: var(--muted); }
	.status.off { color: var(--ember-text); }
	.adder { display: flex; align-items: center; gap: 10px; padding: 0 8px 0 16px; height: 54px; border-radius: 14px; background: var(--surface); box-shadow: var(--shadow); }
	.adder input { flex: 1; border: 0; align-self: stretch; min-width: 0; background: none; font-size: 17px !important; font-family: var(--serif); }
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
	.done .what, .done .amt { color: var(--muted); text-decoration: line-through; }
	.x { width: 28px; height: 28px; color: var(--muted); }
	@media (hover: hover) { li:hover .x { color: var(--text); } }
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
	@media (max-width: 900px) {
		.title { font-size: 21px !important; height: 44px; }
		/* As wide as the back button until there's something to say, so the name stays centred. */
		.status { min-width: 44px; max-width: 110px; padding-right: 10px; text-align: right; line-height: 1.25; }
		.adder { position: sticky; top: calc(var(--safe-t) + 58px); z-index: 10; }
		.order-btn { margin-block: -12px; }
	}
	@media (max-width: 640px) {
		/* The recipes take one line that scrolls sideways, so the items start right below. */
		.recipes { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
		.rchip { flex: none; }
		.rchip a { max-width: 60vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		/* The recipe an item is for goes under it, so the food has the width. */
		.item { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 0 12px; }
		.item .tick { grid-column: 1; grid-row: 1; }
		.item .what { grid-column: 2; grid-row: 1; overflow-wrap: anywhere; }
		.item .amt { grid-column: 3; grid-row: 1; }
		.item .x { grid-column: 4; grid-row: 1; }
		.from { grid-column: 2 / 4; grid-row: 2; justify-self: start; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-bottom: 4px; }
	}
	/* In a shop, one-handed: rows tall enough to hit without looking twice. */
	@media (pointer: coarse) {
		li { min-height: 54px; padding-block: 4px; }
		.plain { align-self: stretch; align-content: center; min-height: 44px; }
		.tick { width: 28px; height: 28px; margin-left: 2px; }
		.x { width: 40px; height: 40px; margin-right: -8px; }
		.rchip .x { width: 34px; height: 34px; margin: 0; }
		.aisle-in { min-height: 44px; }
		.editing { padding-block: 12px; }
	}
</style>
