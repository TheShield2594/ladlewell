<script lang="ts">
	import { t, tn, locale } from '$lib/i18n';
	import { onMount } from 'svelte';
	import { enhance } from '$lib/enhance.svelte';
	import { afterNavigate, invalidateAll } from '$app/navigation';
	import { onReturn } from '$lib/pwa.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import RecipePicker from '$lib/components/RecipePicker.svelte';
	import RepeatFields from '$lib/components/RepeatFields.svelte';
	import UndoToast from '$lib/components/UndoToast.svelte';
	import { overlay } from '$lib/overlay';
	import { formatQuantity, isoDate } from '$lib/format';
	import { formatMoney, formatNutrient, NUTRIENTS } from '$lib/costing';
	import { nutrientLabel } from '$lib/nutrient-labels';
	import SubRecipeChoices from '$lib/components/SubRecipeChoices.svelte';
	import { withScale } from '$lib/scaling';
	import type { Repeat } from '$lib/repeat';
	import { MEALS, type Meal } from '$lib/types';

	let { data, form } = $props();
	let adding = $state<{ date: string; meal: Meal } | null>(null);
	let repeat = $state<Repeat | ''>('');
	let until = $state('');
	let dragging = $state<string | null>(null);
	/** A planned meal's actions, moving it to another day among them: dragging is a shortcut, never the only way. */
	let acting = $state<string | null>(null);
	const actingOn = $derived(data.entries.find((e) => e.id === acting));
	afterNavigate(() => { adding = null; acting = null; });
	function moveEntry(id: string, date: string) {
		moveId = id;
		moveDate = date;
		requestAnimationFrame(() => moveForm.requestSubmit());
	}

	const days = $derived.by(() => {
		const d = new Date(data.start + 'T12:00:00');
		return Array.from({ length: 7 }, (_, i) => {
			const x = new Date(d);
			x.setDate(d.getDate() + i);
			const iso = isoDate(x);
			return { iso, dow: x.toLocaleDateString(locale(), { weekday: 'long' }), dm: x.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }), entries: data.entries.filter((e) => e.date === iso) };
		});
	});
	const rounded = (n: number) => String(Math.round(n * 100) / 100);
	/** What's particular about this time: a different amount than the recipe makes, and its note. */
	const about = (e: (typeof data.entries)[number]) =>
		[e.scale !== 1 && (e.servings ? t('serves {n}', { n: rounded(e.servings * e.scale) }) : `${formatQuantity(e.scale)}×`), e.note].filter(Boolean).join(' · ');
	const shift = (n: number) => {
		const d = new Date(data.start + 'T12:00:00');
		d.setDate(d.getDate() + n * 7);
		return isoDate(d);
	};
	const label = (m: string) =>
		(({ breakfast: t('Breakfast'), lunch: t('Lunch'), dinner: t('Dinner'), side: t('Side'), dessert: t('Dessert'), snack: t('Snack'), drink: t('Drink') }) as Record<string, string>)[m] ??
		m[0].toUpperCase() + m.slice(1);
	onMount(() => onReturn(() => { if (!adding && !acting && !showRules) void invalidateAll(); }));
	let moveForm: HTMLFormElement;
	let moveId = $state(''), moveDate = $state('');
	let showRules = $state(false);
	// Monday first; 2024-01-01 was a Monday
	const DOWS = $derived(Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i, 12).toLocaleDateString(locale(), { weekday: 'long' })));
	/** The days as a rule lists them (0 is Monday), from the one this household's week starts on. */
	const dowOrder = $derived(Array.from({ length: 7 }, (_, i) => (i + data.firstDay + 6) % 7));
	const orList = (items: string[]) => new Intl.ListFormat(locale(), { type: 'disjunction' }).format(items);
	const termName = (list: { slug: string; name: string }[], slug: string) => list.find((x) => x.slug === slug)?.name ?? slug;
	const andList = (items: string[]) => new Intl.ListFormat(locale(), { type: 'conjunction' }).format(items);
	const householdName = (id: string) => data.households.find((h) => h.id === id)?.name ?? id;
	function ruleText(r: (typeof data.rules)[number]) {
		const parts: string[] = [];
		const terms = [...r.categories.map((c) => termName(data.categories, c)), ...r.tags.map((tg) => '#' + termName(data.tags, tg))];
		if (terms.length) parts.push(orList(terms));
		if (r.foods.length) parts.push(t('with {foods}', { foods: orList(r.foods) }));
		if (r.excludeFoods.length) parts.push(t('without {foods}', { foods: orList(r.excludeFoods) }));
		if (r.households.length) parts.push(t('from {households}', { households: orList(r.households.map(householdName)) }));
		return andList(parts);
	}
</script>

<svelte:head><title>{t('Meal plan')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:22px">
	<div class="spread head">
		<div class="stack" style="gap:4px">
			<h1>{days.some((d) => d.iso === data.today) ? t('This week') : t('Meal plan')}</h1>
			<p class="muted">{days[0].dm} – {days[6].dm}</p>
		</div>
		<div class="row weeknav">
			<a class="icon-btn" href="?week={shift(-1)}" aria-label={t('Previous week')}><Icon name="back" /></a>
			<a class="btn sm" href="?">{t('Today')}</a>
			<a class="icon-btn" href="?week={shift(1)}" aria-label={t('Next week')}><Icon name="next" /></a>
		</div>
		<div class="row do">
			<form method="POST" action="?/shop" use:enhance class="row">
				<input type="hidden" name="start" value={data.start} />
				<input type="hidden" name="skipPantry" value="1" />
				{#if data.lists.length > 1}<select class="select" name="list" style="width:auto;min-height:34px;padding:4px 10px" aria-label={t('Shopping list')}>{#each data.lists as l}<option value={l.id}>{l.name}</option>{/each}</select>{/if}
				<button class="btn sm solid"><Icon name="cart" size={16} /> {t('Shop for the week')}</button>
				{#if data.subRecipes.length}<details class="made"><summary class="small">{t('Buy something ready-made?')}</summary><SubRecipeChoices subs={data.subRecipes} /></details>{/if}
			</form>
			<form method="POST" action="?/fill" use:enhance><input type="hidden" name="start" value={data.start} /><button class="btn sm" title={t('A dinner for every empty day, following your rules')}><Icon name="shuffle" size={16} /> {t('Fill the week')}</button></form>
			<form method="POST" action="?/copy" use:enhance><input type="hidden" name="start" value={data.start} /><button class="btn sm" title={t('Plan last week’s meals again, on the same days')}><Icon name="calendar" size={16} /> {t('Copy last week')}</button></form>
			<button class="btn sm ghost" onclick={() => (showRules = !showRules)} aria-expanded={showRules}><Icon name="filter" size={16} /> {t('Rules')}{data.rules.length ? ` (${data.rules.length})` : ''}</button>
		</div>
	</div>
	{#if form?.shopped != null}
		<p class="note-ok" role="status">{t('Added {items} items from {recipes} recipes.', { items: form.shopped, recipes: form.recipes })} <a href="/lists/{form.listId}">{t('Open the list')}</a></p>
	{/if}
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	{#if form?.repeated && form.repeated > 1}<p class="note-ok" role="status">{tn('Planned {n} time', 'Planned {n} times', form.repeated)}</p>{/if}
	{#if form?.filled != null}<p class="note-ok" role="status">{form.filled ? tn('Planned {n} dinner.', 'Planned {n} dinners.', form.filled) : t('Every day already has a dinner.')}</p>{/if}

	{#if form?.copied != null}<p class="note-ok" role="status">{form.copied ? tn('Planned {n} meal from last week.', 'Planned {n} meals from last week.', form.copied) : t('Nothing from last week is missing here.')}</p>{/if}

	{#if showRules}
		<section class="card rules stack">
			<div class="stack" style="gap:4px">
				<h2>{t('Meal-plan rules')}</h2>
				<p class="muted small">{t('Shuffle and “Fill the week” pick from recipes that match. E.g. Friday dinner → #pizza; any breakfast → Breakfast; any meal → without peanuts. The most specific rule wins.')}</p>
			</div>
			<ul class="rows">
				{#each data.rules as r (r.id)}
					<li>
						<span class="grow"><b>{r.day != null ? DOWS[r.day] : t('Any day')}</b>, {r.meal ? label(r.meal) : t('any meal')} →
							{ruleText(r)}</span>
						<form method="POST" action="?/removeRule" use:enhance><input type="hidden" name="id" value={r.id} /><button class="icon-btn" aria-label={t('Remove rule')}><Icon name="x" size={14} /></button></form>
					</li>
				{:else}
					<li class="muted small">{t('No rules yet: shuffle picks from everything, avoiding what you’ve had lately.')}</li>
				{/each}
			</ul>
			<form method="POST" action="?/addRule" use:enhance class="stack" style="gap:10px">
				<div class="row">
					<select class="select inline-sel" name="day" aria-label={t('Day')}><option value="">{t('Any day')}</option>{#each dowOrder as i}<option value={i}>{DOWS[i]}</option>{/each}</select>
					<select class="select inline-sel" name="meal" aria-label={t('Meal')}><option value="">{t('Any meal')}</option>{#each MEALS as m}<option value={m}>{label(m)}</option>{/each}</select>
					<span class="muted">→</span>
					<select class="select inline-sel" name="categories" multiple size="3" aria-label={t('Categories')}>{#each data.categories as c}<option value={c.slug}>{c.name}</option>{/each}</select>
					<select class="select inline-sel" name="tags" multiple size="3" aria-label={t('Tags')}>{#each data.tags as tg}<option value={tg.slug}>#{tg.name}</option>{/each}</select>
					{#if data.households.length > 1}
						<select class="select inline-sel" name="households" multiple size="3" aria-label={t('Recipes from households')} title={t('Only recipes added by these households')}>{#each data.households as h (h.id)}<option value={h.id}>{h.name}</option>{/each}</select>
					{/if}
				</div>
				<div class="row">
					<input class="input food-in" name="foods" list="rule-foods" placeholder={t('With any of these foods (comma-separated)')} aria-label={t('With any of these foods')} />
					<input class="input food-in" name="excludeFoods" list="rule-foods" placeholder={t('Without these foods (comma-separated)')} aria-label={t('Without these foods')} />
					<datalist id="rule-foods">{#each data.foods as fd}<option value={fd}></option>{/each}</datalist>
					<button class="btn sm solid">{t('Add rule')}</button>
				</div>
				{#if form?.ruleError}<p class="err small" role="alert">{form.ruleError}</p>{/if}
			</form>
		</section>
	{/if}

	<form method="POST" action="?/move" use:enhance bind:this={moveForm} hidden><input type="hidden" name="id" value={moveId} /><input type="hidden" name="date" value={moveDate} /></form>

	<div class="week">
		{#each days as d}
			<section class="day" class:today={d.iso === data.today} class:drop={dragging} ondragover={(e) => e.preventDefault()}
				ondrop={() => { if (dragging) { moveEntry(dragging, d.iso); dragging = null; } }} aria-label={d.dow}>
				<header class="spread">
					<div class="when"><h2>{d.dow}</h2><span class="muted small">{d.dm}</span></div>
					<form method="POST" action="?/random" use:enhance>
						<input type="hidden" name="date" value={d.iso} /><input type="hidden" name="meal" value="dinner" />
						<button class="icon-btn" title={t('Pick something for dinner')} aria-label={t('Random dinner for {day}', { day: d.dow })}><Icon name="shuffle" size={18} /></button>
					</form>
				</header>
				<ul>
					{#each d.entries as e (e.id)}
						<li class="entry" class:note={!e.slug} draggable="true" ondragstart={() => (dragging = e.id)} ondragend={() => (dragging = null)}>
							{#if e.slug}
								<a href={withScale(`/r/${e.slug}`, e.scale)} class="thumb" tabindex="-1" aria-hidden="true"><Plate src={e.image} small /></a>
								<div class="txt"><span class="eyebrow">{label(e.meal)}</span><a href={withScale(`/r/${e.slug}`, e.scale)} class="nm serif">{e.name}</a>{#if about(e)}<span class="small muted sub">{about(e)}</span>{/if}</div>
								<a class="icon-btn sm cook" href={withScale(`/r/${e.slug}/cook`, e.scale)} aria-label={t('Cook {name}', { name: e.name })}><Icon name="play" size={14} /></a>
							{:else}
								<div class="txt"><span class="eyebrow">{label(e.meal)}</span><span class="nm serif">{e.title}</span>{#if e.note}<span class="small muted sub">{e.note}</span>{/if}</div>
							{/if}
							<button class="icon-btn sm act" onclick={() => (acting = e.id)} aria-label={t('More about {name}', { name: e.name ?? e.title })} aria-haspopup="dialog"><Icon name="more" size={18} stroke={2.6} /></button>
						</li>
					{/each}
				</ul>
				<button class="add" onclick={() => { repeat = ''; adding = { date: d.iso, meal: 'dinner' }; }}><Icon name="plus" size={16} /> {t('Add')}</button>
			</section>
		{/each}
	</div>

	{#if data.figures.cost || data.figures.nutrition}
		{@const { cost, nutrition, meals } = data.figures}
		<section class="card figures" aria-labelledby="figures-h">
			<h2 id="figures-h">{t('This plan in numbers')}</h2>
			{#if cost}
				<div><p class="big serif">{formatMoney(cost.total, data.currency, locale())}</p>
					<p class="small muted">{t('to cook {n} of {total} meals, from food prices', { n: cost.meals, total: meals })}</p></div>
			{/if}
			{#if nutrition}
				<div><dl>{#each NUTRIENTS as k}{#if nutrition.perDay[k] != null}<div><dt class="small muted">{nutrientLabel(k)}</dt><dd>{formatNutrient(k, nutrition.perDay[k])}</dd></div>{/if}{/each}</dl>
					<p class="small muted">{t('a day on average, for a serving of each meal; known for {n} of {total} meals', { n: nutrition.meals, total: meals })}</p></div>
			{/if}
		</section>
	{/if}
</div>

{#if form?.removed}<UndoToast removed={form.removed} />{/if}

{#if actingOn}
	<div class="sheet-veil dim" onclick={() => (acting = null)} role="presentation"></div>
	<div class="phone-sheet dialog card stack" role="dialog" aria-modal="true" aria-label={actingOn.name ?? actingOn.title} use:overlay={{ onclose: () => (acting = null), swipe: true }}>
		<h2>{actingOn.name ?? actingOn.title}</h2>
		{#if actingOn.slug}
			<div class="two">
				<a class="btn solid" href={withScale(`/r/${actingOn.slug}/cook`, actingOn.scale)}><Icon name="play" size={15} /> {t('Cook')}</a>
				<a class="btn" href={withScale(`/r/${actingOn.slug}`, actingOn.scale)}>{t('View recipe')}</a>
			</div>
		{/if}
		<form method="POST" action="?/edit" class="edit" use:enhance={() => { acting = null; return ({ update }) => update(); }}>
			<input type="hidden" name="id" value={actingOn.id} />
			<label class="field"><span>{t('Meal')}</span>
				<select class="select" name="meal">{#each MEALS as m}<option value={m} selected={m === actingOn.meal}>{label(m)}</option>{/each}</select>
			</label>
			{#if actingOn.slug}
				<input type="hidden" name="per" value={actingOn.servings ?? 1} /><input type="hidden" name="amountWas" value={rounded(actingOn.scale * (actingOn.servings ?? 1))} />
				<label class="field"><span>{actingOn.servings ? t('Servings') : t('Times the recipe')}</span><input class="input" name="amount" inputmode="decimal" value={rounded(actingOn.scale * (actingOn.servings ?? 1))} /></label>
			{:else}
				<label class="field"><span>{t('Name')}</span><input class="input" name="title" value={actingOn.title} required /></label>
			{/if}
			<label class="field wide"><span>{t('Note')}</span><input class="input" name="note" value={actingOn.note} maxlength="1000" /></label>
			<button class="btn wide">{t('Save')}</button>
		</form>
		<fieldset class="moves">
			<legend class="small muted">{t('Move')}</legend>
			{#each days as d (d.iso)}
				<button class="chip" aria-pressed={d.iso === actingOn.date} onclick={() => { const { id, date } = actingOn; acting = null; if (d.iso !== date) moveEntry(id, d.iso); }}>{new Date(d.iso + 'T12:00').toLocaleDateString(locale(), { weekday: 'short' })} <b>{Number(d.iso.slice(8))}</b></button>
			{/each}
		</fieldset>
		<form method="POST" action="?/remove" use:enhance={() => { acting = null; return ({ update }) => update(); }}><input type="hidden" name="id" value={actingOn.id} /><button class="btn danger block"><Icon name="trash" size={16} /> {t('Remove')}</button></form>
		{#if actingOn.series_id}
			<form method="POST" action="?/removeSeries" use:enhance={() => { acting = null; return ({ update }) => update(); }}><input type="hidden" name="id" value={actingOn.id} /><button class="btn danger block">{t('Remove this and all later ones')}</button></form>
		{/if}
	</div>
{/if}

{#if adding}
	<RecipePicker title={t('Add to {day}', { day: new Date(adding.date + 'T12:00').toLocaleDateString(locale(), { weekday: 'long' }) })} onclose={() => (adding = null)}>
		{#snippet extra()}
			<div class="row" style="gap:6px">
				{#each MEALS as m}<button type="button" class="chip" aria-pressed={adding?.meal === m} onclick={() => adding && (adding.meal = m)}>{label(m)}</button>{/each}
			</div>
			{#if adding}<RepeatFields start={adding.date} bind:repeat bind:until />{/if}
		{/snippet}
		{#snippet pick(recipe)}
			<form method="POST" action="?/add" use:enhance={() => async ({ result, update }) => { if (result.type === 'success') adding = null; await update(); }}>
				<input type="hidden" name="date" value={adding?.date} /><input type="hidden" name="meal" value={adding?.meal} />
				<input type="hidden" name="recipe" value={recipe?.id ?? ''} />
				<input type="hidden" name="repeat" value={repeat} /><input type="hidden" name="until" value={until} />
				{#if recipe}<button class="pick-btn">{recipe.name}</button>
				{:else}
					<div class="row" style="flex-wrap:nowrap"><input class="input" name="title" aria-label={t('Note')} placeholder={t('Or just a note: leftovers, eating out…')} /><button class="btn">{t('Add')}</button></div>
				{/if}
			</form>
		{/snippet}
	</RecipePicker>
{/if}

<style>
	.head { flex-wrap: wrap; }
	.weeknav { margin-left: auto; }
	.two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.edit { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.edit .wide { grid-column: 1 / -1; }
	.made[open] { flex-basis: 100%; }
	.made summary { cursor: pointer; padding: 6px 0; }
	.figures { padding: 18px 20px; display: grid; gap: 12px; }
	.figures h2 { font-size: 17px; }
	.figures .big { font-size: 24px; }
	.figures dl { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 0 0 4px; }
	.figures dd { margin: 0; font-family: var(--serif); font-size: 18px; }
	.moves { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; border: 0; margin: 0; padding: 0; }
	.moves legend { padding: 0 0 8px; }
	.moves .chip { display: grid; place-items: center; align-content: center; gap: 0; height: 58px; padding: 0; font-size: 12px; overflow: hidden; }
	.moves b { font-family: var(--serif); font-size: 18px; font-weight: 500; line-height: 1.2; }
	.week { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
	@media (min-width: 1700px) { .week { grid-template-columns: repeat(7, minmax(0, 1fr)); } }
	.day { container: day / inline-size; display: grid; grid-template-rows: auto 1fr auto; gap: 8px; padding: 14px 12px; border-radius: var(--r); border: 1px solid var(--line); min-height: 220px; background: color-mix(in srgb, var(--surface) 45%, transparent); }
	.day.today { background: var(--surface); border-color: var(--text); }
	.day.drop { outline: 1px dashed var(--line-strong); }
	.day h2 { font-size: 17px; }
	ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; align-content: start; }
	.entry { min-width: 0; display: flex; align-items: center; gap: 8px; padding: 6px; border-radius: 12px; background: var(--cream); border: 1px solid var(--line); cursor: grab; }
	.thumb { width: 40px; flex: none; }
	.txt { display: grid; flex: 1; min-width: 0; }
	/* Narrow day columns: put the name on its own full-width line under thumb, meal and actions,
	   instead of squeezing it to one truncated word beside them. */
	@container day (max-width: 240px) {
		.entry { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto auto; column-gap: 6px; row-gap: 6px; }
		.entry .txt { display: contents; }
		.entry .thumb, .entry .eyebrow, .entry .cook, .entry .act { grid-row: 1; }
		.entry .eyebrow { grid-column: 2; }
		.entry.note .eyebrow { grid-column: 1 / 3; }
		.entry .cook { grid-column: 3; }
		.entry .act { grid-column: 4; }
		.entry .nm, .entry .sub { grid-column: 1 / -1; padding: 0 2px; }
	}
	.nm { font-size: 14px; line-height: 1.25; text-decoration: none; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.icon-btn.sm { width: 28px; height: 28px; flex: none; }
	.eyebrow { font-size: 10px; }
	.add { display: flex; align-items: center; justify-content: center; gap: 6px; height: 36px; border-radius: 10px; border: 1px dashed var(--line-strong); background: none; color: var(--muted); cursor: pointer; }
	@media (hover: hover) { .add:hover { color: var(--text); border-style: solid; } }
	.note-ok { padding: 12px 16px; border-radius: 12px; background: var(--surface); }
	.err { color: var(--danger); }
	.rules { padding: 20px; }
	.inline-sel { width: auto; min-width: 140px; }
	.food-in { flex: 1; min-width: 240px; width: auto; }
	:global(.pick-btn) { width: 100%; text-align: left; border: 0; background: none; padding: 10px; border-radius: 10px; cursor: pointer; font-family: var(--serif); font-size: 16px; }
	:global(.pick-btn:hover) { background: color-mix(in srgb, var(--text) 6%, transparent); }
	@media (max-width: 900px) {
		.entry .cook { display: none; }
		.entry { cursor: default; }
		.eyebrow { font-size: 11px; }
	}
	@media (max-width: 640px) {
		.head { gap: 14px; }
		/* Shopping is the week's main job: it gets a row, the other two share one. */
		.do { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
		.do form:first-child, .do .ghost { grid-column: 1 / -1; }
		.made { flex-basis: 100%; }
		.do form:not(:first-child) .btn { width: 100%; }
		.do .ghost { border-color: var(--line-strong); }
		.do form:first-child .btn { flex: 1; min-height: 44px; }
		.do .btn { min-height: 44px; }
		.food-in { min-width: 100%; }
		/* A day is a line: its name, then shuffle and add beside it, so an empty week fits on one screen. */
		.day { min-height: 0; grid-template-columns: minmax(0, 1fr) auto auto; grid-template-rows: auto; align-items: center; gap: 0 2px; padding: 6px 6px 6px 14px; }
		.day header { display: contents; }
		.when { display: flex; align-items: baseline; gap: 8px; }
		.day ul { grid-column: 1 / -1; grid-row: 2; margin-left: -8px; }
		.day ul:empty { display: none; }
		.day ul:not(:empty) { padding: 2px 0; }
		.add { grid-column: 3; grid-row: 1; height: 44px; padding: 0 10px; border: 0; color: var(--text); font-family: var(--serif); }
		.day .icon-btn { width: 44px; height: 44px; }
		.entry { min-height: 56px; padding: 6px 0 6px 8px; }
		.thumb { width: 44px; }
		.nm { font-size: 16px; padding-block: 3px; }
	}
</style>
