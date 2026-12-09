<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import RecipePicker from '$lib/components/RecipePicker.svelte';
	import { MEALS, type Meal } from '$lib/types';

	let { data, form } = $props();
	let adding = $state<{ date: string; meal: Meal } | null>(null);
	let dragging = $state<string | null>(null);

	const days = $derived.by(() => {
		const d = new Date(data.start + 'T12:00:00');
		return Array.from({ length: 7 }, (_, i) => {
			const x = new Date(d);
			x.setDate(d.getDate() + i);
			const iso = x.toISOString().slice(0, 10);
			return { iso, dow: x.toLocaleDateString(undefined, { weekday: 'long' }), dm: x.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), entries: data.entries.filter((e) => e.date === iso) };
		});
	});
	const shift = (n: number) => {
		const d = new Date(data.start + 'T12:00:00');
		d.setDate(d.getDate() + n * 7);
		return d.toISOString().slice(0, 10);
	};
	const label = (m: string) => m[0].toUpperCase() + m.slice(1);
	let moveForm: HTMLFormElement;
	let moveId = $state(''), moveDate = $state('');
</script>

<svelte:head><title>Meal plan · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:22px">
	<div class="spread" style="flex-wrap:wrap">
		<div class="stack" style="gap:4px">
			<h1>This week</h1>
			<p class="muted">{days[0].dm} – {days[6].dm}</p>
		</div>
		<div class="row">
			<a class="icon-btn" href="?week={shift(-1)}" aria-label="Previous week"><Icon name="back" /></a>
			<a class="btn sm" href="?">Today</a>
			<a class="icon-btn" href="?week={shift(1)}" aria-label="Next week"><Icon name="next" /></a>
			<form method="POST" action="?/shop" use:enhance class="row">
				<input type="hidden" name="start" value={data.start} />
				<input type="hidden" name="skipPantry" value="1" />
				{#if data.lists.length > 1}<select class="select" name="list" style="width:auto;min-height:34px;padding:4px 10px" aria-label="Shopping list">{#each data.lists as l}<option value={l.id}>{l.name}</option>{/each}</select>{/if}
				<button class="btn sm solid"><Icon name="cart" size={16} /> Shop for the week</button>
			</form>
		</div>
	</div>
	{#if form?.shopped != null}
		<p class="note-ok">Added {form.shopped} items from {form.recipes} recipes. <a href="/lists/{form.listId}">Open the list</a></p>
	{/if}
	{#if form?.error}<p class="err">{form.error}</p>{/if}

	<form method="POST" action="?/move" use:enhance bind:this={moveForm} hidden><input name="id" value={moveId} /><input name="date" value={moveDate} /></form>

	<div class="week">
		{#each days as d}
			<section class="day" class:today={d.iso === data.today} class:drop={dragging} ondragover={(e) => e.preventDefault()}
				ondrop={() => { if (dragging) { moveId = dragging; moveDate = d.iso; dragging = null; requestAnimationFrame(() => moveForm.requestSubmit()); } }} aria-label={d.dow}>
				<header class="spread">
					<div><h3>{d.dow}</h3><span class="muted small">{d.dm}</span></div>
					<form method="POST" action="?/random" use:enhance>
						<input type="hidden" name="date" value={d.iso} /><input type="hidden" name="meal" value="dinner" />
						<button class="icon-btn" title="Pick something for dinner" aria-label="Random dinner for {d.dow}"><Icon name="shuffle" size={18} /></button>
					</form>
				</header>
				<ul>
					{#each d.entries as e (e.id)}
						<li class="entry" draggable="true" ondragstart={() => (dragging = e.id)} ondragend={() => (dragging = null)}>
							{#if e.slug}
								<a href="/r/{e.slug}" class="thumb"><Plate src={e.image} /></a>
								<div class="stack" style="gap:0;flex:1;min-width:0"><span class="eyebrow">{label(e.meal)}</span><a href="/r/{e.slug}" class="nm serif">{e.name}</a></div>
								<a class="icon-btn sm" href="/r/{e.slug}/cook" aria-label="Cook {e.name}"><Icon name="play" size={14} /></a>
							{:else}
								<div class="stack" style="gap:0;flex:1"><span class="eyebrow">{label(e.meal)}</span><span class="nm serif">{e.title}</span>{#if e.note}<span class="small muted">{e.note}</span>{/if}</div>
							{/if}
							<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={e.id} /><button class="icon-btn sm" aria-label="Remove"><Icon name="x" size={14} /></button></form>
						</li>
					{/each}
				</ul>
				<button class="add" onclick={() => (adding = { date: d.iso, meal: 'dinner' })}><Icon name="plus" size={16} /> Add</button>
			</section>
		{/each}
	</div>
</div>

{#if adding}
	<RecipePicker title="Add to {new Date(adding.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' })}" onclose={() => (adding = null)}>
		{#snippet extra()}
			<div class="row" style="gap:6px">
				{#each MEALS as m}<button type="button" class="chip" aria-pressed={adding?.meal === m} onclick={() => adding && (adding.meal = m)}>{label(m)}</button>{/each}
			</div>
		{/snippet}
		{#snippet pick(recipe)}
			<form method="POST" action="?/add" use:enhance={() => async ({ update }) => { adding = null; await update(); }}>
				<input type="hidden" name="date" value={adding?.date} /><input type="hidden" name="meal" value={adding?.meal} />
				<input type="hidden" name="recipe" value={recipe?.id ?? ''} />
				{#if recipe}<button class="pick-btn">{recipe.name}</button>
				{:else}
					<div class="row" style="flex-wrap:nowrap"><input class="input" name="title" placeholder="Or just a note: leftovers, eating out…" /><button class="btn">Add</button></div>
				{/if}
			</form>
		{/snippet}
	</RecipePicker>
{/if}

<style>
	.week { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
	@media (min-width: 1700px) { .week { grid-template-columns: repeat(7, minmax(0, 1fr)); } }
	.day { display: grid; grid-template-rows: auto 1fr auto; gap: 8px; padding: 14px 12px; border-radius: var(--r); border: 1px solid var(--line); min-height: 220px; background: color-mix(in srgb, var(--surface) 45%, transparent); }
	.day.today { background: var(--surface); border-color: var(--text); }
	.day.drop { outline: 1px dashed var(--line-strong); }
	.day h3 { font-size: 17px; }
	ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; align-content: start; }
	.entry { min-width: 0; display: flex; align-items: center; gap: 8px; padding: 6px; border-radius: 12px; background: var(--cream); border: 1px solid var(--line); cursor: grab; }
	.thumb { width: 40px; flex: none; }
	.nm { font-size: 14px; line-height: 1.25; text-decoration: none; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.icon-btn.sm { width: 28px; height: 28px; flex: none; }
	.eyebrow { font-size: 10px; }
	.add { display: flex; align-items: center; justify-content: center; gap: 6px; height: 36px; border-radius: 10px; border: 1px dashed var(--line-strong); background: none; color: var(--muted); cursor: pointer; }
	.add:hover { color: var(--text); border-style: solid; }
	.note-ok { padding: 12px 16px; border-radius: 12px; background: var(--surface); }
	.err { color: var(--danger); }
	:global(.pick-btn) { width: 100%; text-align: left; border: 0; background: none; padding: 10px; border-radius: 10px; cursor: pointer; font-family: var(--serif); font-size: 16px; }
	:global(.pick-btn:hover) { background: var(--blush); }
	@media (max-width: 700px) { .day { min-height: 0; } }
</style>
