<script lang="ts">
	import { t, tn, locale } from '$lib/i18n';
	import { goto } from '$app/navigation';
	import RecipeCard from '$lib/components/RecipeCard.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { formatMinutes } from '$lib/format';
	import { MAX_FILTER, RECIPE_SWITCHES, type RecipeSummary, type RecipeSwitch } from '$lib/types';

	import { enhance } from '$app/forms';
	let { data, form } = $props();
	const bf = $derived(form as { bulkDone?: string; bulkError?: string } | null);
	let selecting = $state(false);
	let selected = $state<string[]>([]);
	let bulkOp = $state('tag');
	let bulkName = $state('');
	const switchLabel = (k: RecipeSwitch): string =>
		({ public: t('Public'), showAssets: t('Show attachments'), landscapeView: t('Landscape view'), disableComments: t('Turn off notes and comments'), disableAmounts: t('Don’t scale amounts'), hideNutrition: t('Hide nutrition'), locked: t('Locked') })[k];
	const toggleSel = (id: string) => (selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
	let q = $state(data.filters.q);
	let more = $state<RecipeSummary[]>([]);
	let loadingMore = $state(false);
	$effect(() => { void data.results; more = []; });

	const tonight = $derived(data.plan.filter((p) => p.date === data.today));
	const hero = $derived(tonight.find((p) => p.meal === 'dinner') ?? tonight[0]);
	const days = $derived.by(() => {
		const out: { date: string; label: string; items: typeof data.plan }[] = [];
		const d = new Date(data.today + 'T12:00:00');
		for (let i = 0; i < 7; i++) {
			const iso = d.toISOString().slice(0, 10);
			out.push({ date: iso, label: i === 0 ? t('Today') : d.toLocaleDateString(locale(), { weekday: 'short' }), items: data.plan.filter((p) => p.date === iso) });
			d.setDate(d.getDate() + 1);
		}
		return out;
	});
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
	const LIST = { category: 'categories', tag: 'tags', tool: 'tools', food: 'foods' } as const;
	const ALL = { category: 'categoriesAll', tag: 'tagsAll', tool: 'toolsAll', food: 'foodsAll' } as const;
	const kindLabel = (k: Kind): string => ({ category: t('Categories'), tag: t('Tags'), tool: t('Tools'), food: t('Ingredients') })[k];
	/** What each kind can be picked from: the value in the URL (a slug, or a food's name) and what to show. */
	const options = $derived({
		category: data.categories.map((c) => ({ value: c.slug, name: c.name, count: c.count })),
		tag: data.tags.map((c) => ({ value: c.slug, name: c.name, count: c.count })),
		tool: data.tools.map((c) => ({ value: c.slug, name: c.name, count: c.count })),
		food: data.foods.map((f) => ({ value: f.name, name: f.name, count: f.count }))
	});
	const picked = (k: Kind) => data.filters[LIST[k]];
	const nameOf = (k: Kind, v: string) => options[k].find((o) => o.value.toLowerCase() === v.toLowerCase())?.name ?? v;
	const activeCount = $derived(KINDS.reduce((n, k) => n + picked(k).length, 0));
	let showFilters = $state(false);
	let adding = $state<Record<Kind, string>>({ category: '', tag: '', tool: '', food: '' });

	function setList(k: Kind, values: string[]) {
		const u = new URL(location.href);
		u.searchParams.delete(k);
		for (const v of values) u.searchParams.append(k, v);
		if (values.length < 2) u.searchParams.delete(`${k}Mode`);
		goto(u.pathname + u.search, { keepFocus: true, noScroll: true });
	}
	const toggle = (k: Kind, v: string) => setList(k, picked(k).includes(v) ? picked(k).filter((x) => x !== v) : [...picked(k), v]);
	function add(k: Kind) {
		const typed = adding[k].trim().toLowerCase();
		const hit = options[k].find((o) => o.name.toLowerCase() === typed || o.value.toLowerCase() === typed);
		adding[k] = '';
		if (hit && !picked(k).includes(hit.value) && picked(k).length < MAX_FILTER) setList(k, [...picked(k), hit.value]);
	}
	function clearFilters() {
		const u = new URL(location.href);
		for (const k of ['q', 'favorites', ...KINDS, ...KINDS.map((k) => `${k}Mode`)]) u.searchParams.delete(k);
		q = '';
		goto(u.pathname + u.search, { keepFocus: true, noScroll: true });
	}
	let timer: ReturnType<typeof setTimeout>;
	function onSearch() { clearTimeout(timer); timer = setTimeout(() => setParam('q', q.trim() || null), 220); }

	async function loadMore() {
		loadingMore = true;
		const u = new URLSearchParams(location.search);
		u.set('offset', String(data.results.items.length + more.length));
		u.set('limit', '48');
		if (data.filters.seed) u.set('seed', String(data.filters.seed));
		const res = await fetch(`/api/recipes?${u}`);
		more = [...more, ...(await res.json()).items];
		loadingMore = false;
	}
</script>

<svelte:head><title>{t('Recipes')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:34px">
	{#if !data.filtered}
		<section class="hello">
			<div class="stack" style="gap:10px">
				<p class="eyebrow">{greeting}</p>
				{#if hero}
					<h1>{t('Tonight:')} <em>{hero.name ?? hero.title}</em></h1>
					<div class="row">
						{#if hero.minutes}<span class="chip"><Icon name="clock" size={16} />{formatMinutes(hero.minutes, locale())}</span>{/if}
						{#if hero.slug}
							<a class="btn solid sm" href="/r/{hero.slug}/cook"><Icon name="play" size={14} /> {t('Start cooking')}</a>
							<a class="btn sm" href="/r/{hero.slug}">{t('View recipe')}</a>
						{/if}
					</div>
				{:else}
					<h1>{t('What’s cooking tonight?')}</h1>
					<div class="row">
						<a class="btn sm" href="/plan"><Icon name="calendar" size={16} /> {t('Plan the week')}</a>
						<a class="btn sm ghost" href="/?sort=random"><Icon name="shuffle" size={16} /> {t('Surprise me')}</a>
					</div>
				{/if}
			</div>
			{#if hero?.slug}<a class="hero-plate" href="/r/{hero.slug}" aria-label={hero.name}><Plate src={hero.image} /></a>{/if}
		</section>

		<section class="week" aria-label={t('This week')}>
			{#each days as d}
				<a class="day" class:today={d.date === data.today} href="/plan?week={d.date}">
					<span class="eyebrow">{d.label}</span>
					{#if d.items.length}
						{#each d.items.slice(0, 2) as it}<span class="dish serif">{it.name ?? it.title}</span>{/each}
						{#if d.items.length > 2}<span class="muted small">{t('+{n} more', { n: d.items.length - 2 })}</span>{/if}
					{:else}
						<span class="muted small">—</span>
					{/if}
				</a>
			{/each}
		</section>
	{/if}

	<section class="stack" style="gap:16px">
		<div class="spread wrap">
			<h2>{data.filtered ? t('Results') : t('Your recipes')} <span class="muted small sans">{data.results.total}</span></h2>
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
		<div class="searchbar">
			<Icon name="search" />
			<input bind:value={q} oninput={onSearch} placeholder={t('Search by name, ingredient or tag')} aria-label={t('Search recipes')} />
		</div>
		<div class="chips">
			<button class="chip" aria-pressed={!data.filtered} onclick={clearFilters}>{t('All')}</button>
			{#if data.person}
				<button class="chip on" onclick={() => setParam('favorites', null)} aria-label={t('Stop showing {name}’s favorites', { name: data.person.name })}><Icon name="heart" size={14} /> {t('{name}’s favorites', { name: data.person.name })} <Icon name="x" size={14} /></button>
			{:else}
				<button class="chip" aria-pressed={data.filters.favorites} onclick={() => setParam('favorites', data.filters.favorites ? null : '1')}><Icon name="heart" size={14} /> {t('Favorites')}</button>
			{/if}
			<button class="chip" aria-pressed={showFilters} aria-expanded={showFilters} aria-controls="filters" onclick={() => (showFilters = !showFilters)}><Icon name="list" size={14} /> {activeCount ? t('Filters ({n})', { n: activeCount }) : t('Filters')}</button>
			{#each data.categories as c}
				<button class="chip" aria-pressed={data.filters.categories.includes(c.slug)} onclick={() => toggle('category', c.slug)}>{c.name}</button>
			{/each}
			{#each (['tag', 'tool', 'food'] as const) as k}
				{#each picked(k) as v (v)}
					<button class="chip on" onclick={() => toggle(k, v)} aria-label={t('Remove filter {name}', { name: nameOf(k, v) })}>{k === 'tag' ? '#' : ''}{nameOf(k, v)} <Icon name="x" size={14} /></button>
				{/each}
			{/each}
		</div>
		{#if showFilters}
			<div class="filters card" id="filters">
				{#each KINDS as k (k)}
					{@const chosen = picked(k)}
					<fieldset class="fgroup stack">
						<div class="spread">
							<legend class="eyebrow">{kindLabel(k)}</legend>
							{#if chosen.length > 1}
								<div class="seg" role="group" aria-label={t('Match')}>
									<button type="button" aria-pressed={!data.filters[ALL[k]]} onclick={() => setParam(`${k}Mode`, null)}>{t('Any')}</button>
									<button type="button" aria-pressed={data.filters[ALL[k]]} onclick={() => setParam(`${k}Mode`, 'all')}>{t('All')}</button>
								</div>
							{/if}
						</div>
						{#if chosen.length}
							<div class="row" style="gap:6px">
								{#each chosen as v (v)}<button type="button" class="chip on sm-chip" onclick={() => toggle(k, v)} aria-label={t('Remove filter {name}', { name: nameOf(k, v) })}>{nameOf(k, v)} <Icon name="x" size={12} /></button>{/each}
							</div>
						{/if}
						{#if chosen.length >= MAX_FILTER}
							<span class="muted small" role="status">{t('That’s the most for one filter ({n}). Remove one to add another.', { n: MAX_FILTER })}</span>
						{:else if options[k].length}
							<form class="row addf" onsubmit={(e) => { e.preventDefault(); add(k); }}>
								<input class="input" list="opts-{k}" bind:value={adding[k]} onchange={() => add(k)} placeholder={t('Add…')} aria-label={t('Add a filter: {kind}', { kind: kindLabel(k) })} />
								<datalist id="opts-{k}">{#each options[k] as o (o.value)}{#if !chosen.includes(o.value)}<option value={o.name}>{o.count}</option>{/if}{/each}</datalist>
							</form>
						{:else}<span class="muted small">—</span>{/if}
					</fieldset>
				{/each}
				{#if data.people.length}
					<fieldset class="fgroup stack">
						<legend class="eyebrow">{t('Whose favorites')}</legend>
						<select class="select sm" aria-label={t('Whose favorites')} value={data.person?.username ?? (data.filters.favorites ? '1' : '')} onchange={(e) => setParam('favorites', e.currentTarget.value || null)}>
							<option value="">{t('Anyone’s recipes')}</option>
							<option value="1">{t('My favorites')}</option>
							{#each data.people as p (p.id)}<option value={p.username}>{t('{name}’s favorites', { name: p.name })}</option>{/each}
						</select>
						{#if data.person}<span class="muted small">{t('Stars show {name}’s ratings.', { name: data.person.name })}</span>{/if}
					</fieldset>
				{/if}
				{#if activeCount}<button type="button" class="btn sm ghost clearall" onclick={clearFilters}>{t('Clear filters')}</button>{/if}
			</div>
		{/if}
	</section>

	{#if data.recent.length && data.results.total > 8}
		<section class="stack">
			<h3 class="eyebrow">{t('Recently added')}</h3>
			<div class="strip">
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
			{#each [...data.results.items, ...more] as r (r.id)}
				{#if selecting}
					<div class="selwrap" class:on={selected.includes(r.id)}>
						<RecipeCard {r} />
						<button class="selhit" onclick={() => toggleSel(r.id)} aria-pressed={selected.includes(r.id)} aria-label={t('Select {name}', { name: r.name })}><span class="box"><Icon name="check" size={14} /></span></button>
					</div>
				{:else}<RecipeCard {r} />{/if}
			{/each}
		</section>
		{#if data.results.items.length + more.length < data.results.total}
			<div style="display:flex;justify-content:center"><button class="btn" onclick={loadMore} disabled={loadingMore}>{loadingMore ? t('Loading…') : t('Show more')}</button></div>
		{/if}
	{/if}
</div>

{#if selecting}
	<form class="bulkbar card" method="POST" action="?/bulk" use:enhance={({ formData, cancel }) => {
		if (bulkOp === 'delete' && !confirm(tn('Delete {n} recipe? This can’t be undone.', 'Delete {n} recipes? This can’t be undone.', selected.length))) return cancel();
		if (bulkOp === 'export') { cancel(); location.href = `/api/export?ids=${selected.join(',')}`; return; }
		formData.set('ids', selected.join(','));
		return async ({ update }) => { await update(); selected = []; };
	}}>
		<span class="small"><b>{selected.length}</b> {t('selected')}</span>
		<button type="button" class="btn sm ghost" onclick={() => (selected = selected.length ? [] : [...data.results.items, ...more].map((r) => r.id))}>{selected.length ? t('None') : t('All shown')}</button>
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
		{#if bf?.bulkDone}<span class="small muted">{bf.bulkDone}</span>{/if}
		{#if bf?.bulkError}<span class="small" style="color:var(--danger)">{bf.bulkError}</span>{/if}
	</form>
{/if}

<style>
	.selwrap { position: relative; }
	.selhit { position: absolute; inset: 0; border: 2px solid transparent; border-radius: var(--r-lg); background: transparent; cursor: pointer; display: flex; align-items: flex-start; justify-content: flex-end; padding: 12px; }
	.selwrap.on .selhit { border-color: var(--text); background: color-mix(in srgb, var(--ember) 8%, transparent); }
	.box { width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid var(--line-strong); background: var(--surface); display: grid; place-items: center; color: transparent; }
	.selwrap.on .box { background: var(--text); border-color: var(--text); color: var(--surface); }
	.bulkbar { position: fixed; z-index: 30; left: calc(50% + 124px); transform: translateX(-50%); bottom: 24px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px; max-width: calc(100vw - 32px); }
	.bulkbar .select, .bulkbar .input { width: auto; min-height: 36px; padding: 4px 10px; }
	.bulkbar .input { width: 160px; }
	@media (max-width: 900px) { .bulkbar { left: 50%; bottom: calc(env(safe-area-inset-bottom) + 86px); } }
	.hello { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 24px; padding-top: 12px; }
	.hello h1 em { font-style: italic; }
	.hero-plate { width: clamp(120px, 20vw, 210px); display: block; animation: spin-in 1.2s var(--ease); }
	@keyframes spin-in { from { transform: rotate(-40deg) scale(0.9); opacity: 0; } }
	.week { display: grid; grid-template-columns: repeat(7, minmax(110px, 1fr)); gap: 8px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
	.day { display: grid; align-content: start; gap: 4px; padding: 12px; border-radius: var(--r); border: 1px solid var(--line); text-decoration: none; min-height: 92px; }
	.day.today { background: var(--surface); border-color: var(--text); }
	.dish { font-size: 14px; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.sans { font-family: var(--sans); }
	.sort { width: auto; min-height: 38px; padding: 6px 12px; }
	.searchbar { display: flex; align-items: center; gap: 10px; padding: 0 16px; height: 50px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); }
	.searchbar input { flex: 1; border: 0; background: transparent; outline: none; font-size: 16px; }
	.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; padding: 16px; }
	.fgroup { border: 0; margin: 0; padding: 0; gap: 8px; min-width: 0; }
	.fgroup legend { float: left; padding: 0; }
	.addf .input { min-height: 36px; padding: 4px 10px; }
	.sm-chip { height: 28px; font-size: 13px; }
	.clearall { justify-self: start; align-self: end; }
	.seg { display: inline-flex; border: 1px solid var(--line-strong); border-radius: 999px; overflow: hidden; }
	.seg button { border: 0; background: none; padding: 2px 10px; font-size: 12px; cursor: pointer; color: var(--muted); }
	.seg button[aria-pressed='true'] { background: var(--text); color: var(--surface); }
	.chips { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 2px; }
	.strip { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(200px, 230px); gap: 16px; overflow-x: auto; padding: 4px 2px 12px; scrollbar-width: thin; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; }
	.empty { padding: 48px 24px; display: grid; gap: 14px; justify-items: center; text-align: center; }
	@media (max-width: 600px) {
		.hello { grid-template-columns: 1fr; }
		.hero-plate { display: none; }
		.grid { grid-template-columns: repeat(2, 1fr); gap: 12px; }
	}
</style>
