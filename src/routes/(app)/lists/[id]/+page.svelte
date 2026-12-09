<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import { formatQuantity, unitFor } from '$lib/format';
	import { parseIngredient } from '$lib/parse';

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
		for (const i of open) by.set(i.aisle ?? 'Other', [...(by.get(i.aisle ?? 'Other') ?? []), i]);
		return [...by.entries()].sort((a, b) => (a[0] === 'Other' ? 1 : b[0] === 'Other' ? -1 : a[0].localeCompare(b[0])));
	});
	const done = $derived(items.filter((i) => i.checked));

	function queue(op: object) {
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
		const t = setInterval(flush, 15000);
		return () => { removeEventListener('online', on); removeEventListener('offline', off); clearInterval(t); };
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
			items.push({ id, list_id: data.list.id, checked: 0, quantity: p.food ? p.quantity : null, unit: p.food ? p.unit : null, food: p.food ?? line, note: p.food ? p.note : null, aisle: null, position: 9999 } as Item);
			queue({ op: 'add', id, text: line });
		}
		text = '';
	}
	const amount = (i: Item) => [formatQuantity(i.quantity), unitFor(i.unit, i.quantity)].filter(Boolean).join(' ');
</script>

<svelte:head><title>{data.list.name} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:20px;max-width:760px">
	<div class="spread">
		<a class="icon-btn" href="/lists" aria-label="All lists"><Icon name="back" size={22} /></a>
		<form method="POST" action="?/rename" use:enhance class="title-form">
			<input class="title serif" name="name" value={data.list.name} aria-label="List name" onchange={(e) => e.currentTarget.form?.requestSubmit()} />
		</form>
		<span class="status small" class:off={!online}>{!online ? `Offline · ${pending} saved` : pending ? 'Syncing…' : ''}</span>
	</div>

	<form class="adder" onsubmit={add}>
		<Icon name="plus" />
		<input bind:value={text} placeholder="Add item, e.g. 2 lemons" aria-label="Add item" />
		<button class="btn sm solid" disabled={!text.trim()}>Add</button>
	</form>

	{#each groups as [aisle, list] (aisle)}
		<section class="stack" style="gap:2px">
			<h3 class="eyebrow">{aisle}</h3>
			<ul>
				{#each list as i (i.id)}
					<li>
						<button class="tick" onclick={() => toggle(i)} aria-label="Got {i.food}"></button>
						<span class="what serif">{i.food}{#if i.note}<span class="muted small">, {i.note}</span>{/if}
							{#if i.recipe_name}<a class="from small muted" href="/r/{i.recipe_slug}">{i.recipe_name}</a>{/if}</span>
						<span class="amt">{amount(i)}</span>
						<button class="icon-btn x" onclick={() => remove(i)} aria-label="Remove {i.food}"><Icon name="x" size={14} /></button>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		{#if !done.length}<p class="muted empty">Nothing on the list. Add items above, or send a recipe here from its page.</p>{/if}
	{/each}

	{#if done.length}
		<section class="stack" style="gap:8px">
			<div class="spread" style="flex-wrap:wrap">
				<h3 class="eyebrow">In the basket · {done.length}</h3>
				<div class="row" style="gap:6px">
					<form method="POST" action="?/putAway" use:enhance={() => async () => { localStorage.removeItem(KEY); await invalidateAll(); }}><button class="btn sm" title="Add checked items to your pantry"><Icon name="jar" size={16} /> Put away</button></form>
					<form method="POST" action="?/clear" use:enhance><button class="btn sm ghost">Clear</button></form>
				</div>
			</div>
			<ul class="done">
				{#each done as i (i.id)}
					<li><button class="tick on" onclick={() => toggle(i)} aria-label="Put {i.food} back"><Icon name="check" size={13} stroke={2.4} /></button><span class="what serif">{i.food}</span><span class="amt">{amount(i)}</span></li>
				{/each}
			</ul>
		</section>
	{/if}
	{#if form?.putAway != null}<p class="muted small">{form.putAway} items added to your <a href="/pantry">pantry</a>.</p>{/if}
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
	.amt { font-variant-numeric: tabular-nums; color: var(--ink-2); }
	.tick { width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--line-strong); background: none; cursor: pointer; flex: none; display: grid; place-items: center; color: var(--surface); }
	.tick.on { background: var(--text); border-color: var(--text); }
	.done .what, .done .amt { color: var(--ink-4); text-decoration: line-through; }
	.x { width: 28px; height: 28px; opacity: 0.5; }
	li:hover .x { opacity: 1; }
	.empty { text-align: center; padding: 40px 0; }
</style>
