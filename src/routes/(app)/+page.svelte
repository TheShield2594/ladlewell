<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Snapshot } from './$types';
	import { t, locale } from '$lib/i18n';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import RecipeCard from '$lib/components/RecipeCard.svelte';
	import WeekStrip from '$lib/components/WeekStrip.svelte';
	import FilterBar from '$lib/components/FilterBar.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { formatMinutes } from '$lib/format';
	import { withScale } from '$lib/scaling';
	import { NUTRIENTS, limitParam } from '$lib/costing';
	import { RECIPE_SWITCHES, type RecipeSummary, type RecipeSwitch } from '$lib/types';

	import { enhance } from '$lib/enhance.svelte';
	let { data, form } = $props();
	const bf = $derived(form as { bulkDone?: string; bulkError?: string; trashed?: string[] } | null);
	let selecting = $state(false);
	let selected = $state<string[]>([]);
	let bulkOp = $state('tag');
	let bulkName = $state('');
	const switchLabel = (k: RecipeSwitch): string =>
		({ public: t('Public'), showAssets: t('Show attachments'), landscapeView: t('Landscape view'), disableComments: t('Turn off notes and comments'), disableAmounts: t('Don’t scale amounts'), hideNutrition: t('Hide nutrition'), locked: t('Locked') })[k];
	const toggleSel = (id: string) => (selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
	let q = $state(untrack(() => data.filters.q));
	let more = $state<RecipeSummary[]>([]);
	let loadingMore = $state(false);
	let moreFailed = $state(false);
	$effect(() => { void data.results; more = []; moreFailed = false; });
	/** Each recipe once: the library can shift between one page being fetched and the next, or before coming back here. */
	const shown = $derived([...new Map([...data.results.items, ...more].map((r) => [r.id, r])).values()]);
	// The shuffle goes in the address, so coming back shows the same order.
	let qBefore = '';
	beforeNavigate(() => { qBefore = q; });
	afterNavigate(({ type }) => {
		// A link or Back: the box shows what the address says, unless someone typed in it meanwhile.
		if ((type === 'popstate' || type === 'link') && q === qBefore) { clearTimeout(timer); q = data.filters.q; }
		const u = new URL(location.href);
		if (!data.filters.seed || u.searchParams.has('seed')) return;
		u.searchParams.set('seed', String(data.filters.seed));
		void goto(u, { replaceState: true, noScroll: true, keepFocus: true });
	});
	// Back from a recipe further down the list: the extra pages come back too, and the place you were at.
	export const snapshot: Snapshot<{ more: RecipeSummary[]; y: number }> = {
		capture: () => ({ more: $state.snapshot(more), y: scrollY }),
		restore: async (s) => {
			if (!s.more.length) return;
			await tick();
			more = s.more;
			await tick();
			scrollTo({ top: s.y, behavior: 'instant' });
		}
	};

	const tonight = $derived(data.plan.filter((p) => p.date === data.today));
	const hero = $derived(tonight.find((p) => p.meal === 'dinner') ?? tonight[0]);
	const greeting = $derived.by(() => {
		const h = new Date().getHours();
		return h < 11 ? t('Good morning') : h < 17 ? t('Good afternoon') : t('Good evening');
	});

	function setParam(k: string, v: string | null) {
		const u = new URL(location.href);
		if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
		if (k === 'sort') { if (v === 'random') u.searchParams.set('seed', String(1 + Math.floor(Math.random() * 999_999))); else u.searchParams.delete('seed'); }
		goto(u.pathname + u.search, { keepFocus: true, noScroll: true, replaceState: k === 'q' });
	}

	type Kind = 'category' | 'tag' | 'tool' | 'food';
	const KINDS: Kind[] = ['category', 'tag', 'tool', 'food'];

	function setList(k: Kind | 'without', values: string[]) {
		const u = new URL(location.href);
		u.searchParams.delete(k);
		for (const v of values) u.searchParams.append(k, v);
		if (values.length < 2) u.searchParams.delete(`${k}Mode`);
		goto(u.pathname + u.search, { keepFocus: true, noScroll: true });
	}
	function clearFilters() {
		const u = new URL(location.href);
		for (const k of ['q', 'favorites', 'diet', 'without', ...KINDS, ...KINDS.map((k) => `${k}Mode`), ...NUTRIENTS.flatMap((k) => [limitParam('min', k), limitParam('max', k)])]) u.searchParams.delete(k);
		clearTimeout(timer);
		q = '';
		goto(u.pathname + u.search, { keepFocus: true, noScroll: true });
	}
	let timer: ReturnType<typeof setTimeout>;
	function onSearch() { clearTimeout(timer); timer = setTimeout(() => setParam('q', q.trim() || null), 220); }

	async function loadMore() {
		loadingMore = true;
		moreFailed = false;
		const from = data.results;
		const u = new URLSearchParams(location.search);
		u.set('offset', String(data.results.items.length + more.length));
		u.set('limit', '48');
		if (data.filters.seed) u.set('seed', String(data.filters.seed));
		try {
			const res = await fetch(`/api/recipes?${u}`);
			if (!res.ok) throw new Error(String(res.status));
			const { items } = await res.json();
			// Another search may have come up meanwhile; these belong to the last one.
			if (data.results === from) more = [...more, ...items];
		} catch {
			moreFailed = data.results === from;
		} finally {
			loadingMore = false;
		}
	}
</script>

<svelte:head><title>{t('Recipes')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:34px">
	{#if data.trashed || bf?.trashed?.length}
		<form class="undo card row" method="POST" action="/trash?/restore" role="status">
			<!-- A bulk delete on this page is newer than the one the address names. -->
			{#if bf?.trashed?.length}
				<span>{bf.bulkDone}</span>
				{#each bf.trashed as id (id)}<input type="hidden" name="id" value={id} />{/each}<input type="hidden" name="next" value="/" />
			{:else if data.trashed}
				<span>{t('“{name}” is in the trash.', { name: data.trashed.name })}</span>
				<input type="hidden" name="id" value={data.trashed.id} /><input type="hidden" name="next" value="/r/{data.trashed.slug}" />
			{/if}
			<button class="btn sm solid"><Icon name="reset" size={15} /> {t('Undo')}</button>
			<a class="btn sm ghost" href="/trash">{t('Open the trash')}</a>
		</form>
	{/if}
	{#if !data.filtered}
		<section class="hello">
			<div class="stack hello-text">
				<p class="eyebrow greeting">{greeting}</p>
				{#if hero}
					<h1>{t('Tonight:')} <em>{hero.name ?? hero.title}</em></h1>
					<div class="row hello-do">
						{#if hero.minutes}<span class="chip"><Icon name="clock" size={16} />{formatMinutes(hero.minutes, locale())}</span>{/if}
						{#if hero.slug}
							<a class="btn solid sm" href={withScale(`/r/${hero.slug}/cook`, hero.scale)}><Icon name="play" size={14} /> {t('Start cooking')}</a>
							<a class="btn sm" href={withScale(`/r/${hero.slug}`, hero.scale)}>{t('View recipe')}</a>
						{/if}
					</div>
				{:else}
					<h1>{t('What’s cooking tonight?')}</h1>
					<div class="row hello-do">
						<a class="btn sm" href="/plan"><Icon name="calendar" size={16} /> {t('Plan the week')}</a>
						<a class="btn sm ghost" href="/?sort=random"><Icon name="shuffle" size={16} /> {t('Surprise me')}</a>
					</div>
				{/if}
			</div>
			{#if hero?.slug}<a class="hero-plate" href="/r/{hero.slug}" tabindex="-1" aria-hidden="true"><Plate src={hero.image} sizes="(max-width: 600px) 104px, 210px" /></a>{/if}
		</section>

		<WeekStrip plan={data.plan} today={data.today} />
	{/if}

	{#if data.filtered}<h1 class="visually-hidden">{t('Recipes')}</h1>{/if}
	<section class="stack" style="gap:16px">
		<div class="spread wrap">
			<h2 aria-live="polite" aria-atomic="true">{data.filtered ? t('Results') : t('Your recipes')} <span class="muted small sans">{data.results.total}</span></h2>
			<div class="row" style="gap:8px">
			<button class="btn sm ghost" onclick={() => { selecting = !selecting; selected = []; }} aria-pressed={selecting}>{selecting ? t('Done') : t('Select')}</button>
			<select class="select sort" value={data.filters.sort} onchange={(e) => setParam('sort', e.currentTarget.value)} aria-label={t('Sort')}>
				<option value="recent">{t('Newest')}</option>
				<option value="updated">{t('Recently edited')}</option>
				<option value="made">{t('Last made')}</option>
				<option value="name">{t('A–Z')}</option>
				<option value="rating">{t('Top rated')}</option>
				<option value="quick">{t('Quickest')}</option>
				<option value="random">{t('Shuffle')}</option>
			</select>
			</div>
		</div>
		<div class="searchbar boxed">
			<Icon name="search" />
			<input type="search" enterkeyhint="search" autocapitalize="none" bind:value={q} oninput={onSearch} onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()} placeholder={t('Search by name, ingredient or tag')} aria-label={t('Search recipes')} />
		</div>
		<FilterBar
			filtered={data.filtered}
			filters={data.filters}
			person={data.person}
			people={data.people}
			categories={data.categories}
			tags={data.tags}
			tools={data.tools}
			onparam={setParam}
			onsetlist={setList}
			onclear={clearFilters}
		/>
		{#if data.results.close}<p class="muted" role="status">{t('Nothing matches “{q}” exactly. These come close.', { q: data.filters.q })}</p>{/if}
	</section>

	{#if data.recent.length && data.results.total > 8}
		<section class="stack">
			<h2 class="eyebrow">{t('Recently added')}</h2>
			<div class="strip bleed">
				{#each data.recent as r (r.id)}<RecipeCard {r} />{/each}
			</div>
		</section>
	{/if}

	{#if data.results.total === 0}
		<div class="empty card">
			{#if data.filtered}
				<h2>{t('Nothing found')}</h2>
				<p class="muted">{t('Try another word, or clear the filters.')}</p>
				<a class="btn" href="/">{t('Clear filters')}</a>
			{:else}
				<h2>{t('Your cookbook is empty')}</h2>
				<p class="muted">{t('Bring your recipes over from Mealie or another app, paste a link, or write one down.')}</p>
				<div class="row" style="justify-content:center">
					<a class="btn solid" href="/import"><Icon name="upload" size={18} /> {t('Import from Mealie')}</a>
					<a class="btn" href="/r/new"><Icon name="plus" size={18} /> {t('New recipe')}</a>
				</div>
			{/if}
		</div>
	{:else}
		<section class="grid">
			{#each shown as r (r.id)}
				{#if selecting}
					<div class="selwrap" class:on={selected.includes(r.id)}>
						<div inert><RecipeCard {r} /></div>
						<button class="selhit" onclick={() => toggleSel(r.id)} aria-pressed={selected.includes(r.id)} aria-label={t('Select {name}', { name: r.name })}><span class="box"><Icon name="check" size={14} /></span></button>
					</div>
				{:else}<RecipeCard {r} />{/if}
			{/each}
		</section>
		{#if data.results.items.length + more.length < data.results.total}
			<div class="more">
				{#if moreFailed}<p class="err small" role="alert">{t('Couldn’t load more recipes. Check your connection and try again.')}</p>{/if}
				<button class="btn" onclick={loadMore} disabled={loadingMore}>{loadingMore ? t('Loading…') : t('Show more')}</button>
			</div>
		{/if}
	{/if}
</div>

{#if selecting}
	<form class="bulkbar card" method="POST" action="?/bulk" use:enhance={({ formData, cancel }) => {
		if (bulkOp === 'export') { cancel(); location.href = `/api/export?ids=${selected.join(',')}`; return; }
		formData.set('ids', selected.join(','));
		return async ({ result, update }) => { await update(); if (result.type === 'success') selected = []; };
	}}>
		<span class="small"><b>{selected.length}</b> {t('selected')}</span>
		<button type="button" class="btn sm ghost" onclick={() => (selected = selected.length ? [] : shown.map((r) => r.id))}>{selected.length ? t('None') : t('All shown')}</button>
		<select class="select" name="op" bind:value={bulkOp} aria-label={t('Action')}>
			<option value="tag">{t('Add tag')}</option><option value="untag">{t('Remove tag')}</option><option value="category">{t('Add category')}</option><option value="tool">{t('Add tool')}</option>
			<option value="favorite">{t('Favorite')}</option><option value="list">{t('Add to shopping list')}</option><option value="export">{t('Export (.zip)')}</option><option value="settings">{t('Change settings')}</option><option value="delete">{t('Delete')}</option>
		</select>
		{#if ['tag', 'untag', 'category', 'tool'].includes(bulkOp)}
			<input class="input" name="name" bind:value={bulkName} placeholder={t('Name')} list="bulk-terms" aria-label={t('Name')} />
			<datalist id="bulk-terms">{#each bulkOp === 'category' ? data.categories : data.tags as term}<option value={term.name}></option>{/each}</datalist>
		{:else if bulkOp === 'settings'}
			<select class="select" name="setting" aria-label={t('Setting')}>{#each RECIPE_SWITCHES as k (k)}<option value={k}>{switchLabel(k)}</option>{/each}</select>
			<select class="select" name="value" aria-label={t('Turn on or off')}><option value="on">{t('On')}</option><option value="off">{t('Off')}</option></select>
		{/if}
		<button class="btn sm solid" class:danger={bulkOp === 'delete'} disabled={!selected.length}>{t('Apply')}</button>
		{#if bf?.bulkDone}<span class="small muted" role="status">{bf.bulkDone}</span>{/if}
		{#if bf?.bulkError}<span class="small" style="color:var(--danger)" role="alert">{bf.bulkError}</span>{/if}
	</form>
{/if}

<style>
	.more { display: grid; justify-items: center; gap: 10px; }
	.undo { gap: 10px; flex-wrap: wrap; padding: 10px 14px; }
	.undo span { flex: 1 1 200px; }
	.selwrap { position: relative; }
	.selhit { position: absolute; inset: 0; border: 2px solid transparent; border-radius: var(--r-lg); background: transparent; cursor: pointer; display: flex; align-items: flex-start; justify-content: flex-end; padding: 12px; }
	.selwrap.on .selhit { border-color: var(--text); background: color-mix(in srgb, var(--ember) 8%, transparent); }
	.box { width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid var(--line-strong); background: var(--surface); display: grid; place-items: center; color: transparent; }
	.selwrap.on .box { background: var(--text); border-color: var(--text); color: var(--surface); }
	.bulkbar { position: fixed; z-index: 30; left: calc(50% + 124px); transform: translateX(-50%); bottom: 24px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px; max-width: calc(100vw - 32px); }
	.bulkbar .select, .bulkbar .input { width: auto; min-height: 36px; padding: 4px 10px; }
	.bulkbar .input { width: 160px; }
	/* It takes the tab bar's place while recipes are being picked (see the app layout). */
	@media (max-width: 900px) {
		.bulkbar { left: 12px; right: 12px; transform: none; max-width: 560px; margin-inline: auto; bottom: var(--tabs-gap); display: grid; grid-template-columns: 1fr 1fr; padding: 12px; }
		.bulkbar .select, .bulkbar .input { width: 100%; min-height: 44px; }
		.bulkbar .btn { min-height: 44px; }
		.bulkbar > button.solid { grid-column: 1 / -1; }
		.bulkbar > button.ghost { justify-self: end; }
	}
	.hello-text { gap: 10px; }
	.hello { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 24px; padding-top: 12px; }
	.hello h1 em { font-style: italic; }
	.hero-plate { width: clamp(120px, 20vw, 210px); display: block; animation: spin-in 1.2s var(--ease); }
	@keyframes spin-in { from { transform: rotate(-40deg) scale(0.9); opacity: 0; } }
	.sans { font-family: var(--sans); }
	.sort { width: auto; min-height: 38px; padding: 6px 12px; }
	.searchbar { display: flex; align-items: center; gap: 10px; padding: 0 16px; height: 50px; border-radius: 14px; border: 1px solid var(--field); background: var(--surface); }
	.searchbar input::-webkit-search-cancel-button { appearance: none; }
	.searchbar input { flex: 1; min-width: 0; align-self: stretch; border: 0; background: transparent; font-size: 16px; }
	.strip { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(200px, 230px); gap: 16px; overflow-x: auto; padding: 4px 2px 12px; scrollbar-width: thin; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; }
	.empty { padding: 48px 24px; display: grid; gap: 14px; justify-items: center; text-align: center; }
	@media (max-width: 600px) {
		/* Tonight's plate stays beside its name; what you can do about it runs underneath. */
		.hello { grid-template-columns: minmax(0, 1fr) auto; gap: 14px 16px; padding-top: 0; }
		.hello-text { display: contents; }
		.greeting { display: none; }
		.hello h1 { font-size: 28px; }
		.hello-do { grid-column: 1 / -1; grid-row: 2; gap: 8px; }
		.hello-do .btn { flex: 1 0 auto; min-height: 44px; padding: 0 12px; white-space: nowrap; }
		.hello-do .chip { height: 44px; border: 0; padding: 0 6px 0 0; }
		.hero-plate { width: 104px; grid-row: 1; grid-column: 2; }
		.sort { field-sizing: content; max-width: 46vw; }
		.grid { grid-template-columns: repeat(2, 1fr); gap: 12px; }
	}
</style>
