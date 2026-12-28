<script lang="ts">
	import { t } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import { MAX_FILTER } from '$lib/types';
	import type { Person } from '$lib/server/people';
	import { ALLERGENS, DIETS, type Allergen, type Diet } from '$lib/diet';
	import { allergenLabel, dietLabel } from '$lib/diet-labels';
	import { NUTRIENTS, limitParam, nutrientUnit, positive, type Nutrient, type NutrientLimits } from '$lib/costing';
	import { nutrientLabel } from '$lib/nutrient-labels';

	type Kind = 'category' | 'tag' | 'tool' | 'food';
	const KINDS: Kind[] = ['category', 'tag', 'tool', 'food'];
	const LIST = { category: 'categories', tag: 'tags', tool: 'tools', food: 'foods' } as const;
	const ALL = { category: 'categoriesAll', tag: 'tagsAll', tool: 'toolsAll', food: 'foodsAll' } as const;

	let {
		/** Whether any filter is on — drives the chips row's "All" state. */
		filtered,
		/** The picked values, straight from the URL. */
		filters,
		person,
		people,
		categories,
		tags,
		tools,
		/** A single URL param changed (sort modes, favorites). */
		onparam,
		/** A whole kind's picked values replaced (`without`: allergens to leave out). */
		onsetlist,
		/** Every filter and the search cleared. */
		onclear
	}: {
		filtered: boolean;
		filters: {
			categories: string[];
			categoriesAll: boolean;
			tags: string[];
			tagsAll: boolean;
			tools: string[];
			toolsAll: boolean;
			foods: string[];
			foodsAll: boolean;
			favorites: boolean;
			diet?: Diet;
			without: string[];
			nutrition: NutrientLimits;
		};
		person: Person | null;
		people: Person[];
		categories: { name: string; slug: string; count: number }[];
		tags: { name: string; slug: string; count: number }[];
		tools: { name: string; slug: string; count: number }[];
		onparam: (k: string, v: string | null) => void;
		onsetlist: (k: Kind | 'without', values: string[]) => void;
		onclear: () => void;
	} = $props();

	const kindLabel = (k: Kind): string => ({ category: t('Categories'), tag: t('Tags'), tool: t('Tools'), food: t('Ingredients') })[k];
	/** Every food in the library: a long list, so it's only asked for when the filters open. Null until it's here. */
	let foods = $state<{ name: string; count: number }[] | null>(null);
	async function loadFoods() {
		try {
			const res = await fetch('/api/foods');
			if (res.ok) foods = await res.json();
		} catch { /* no connection: opening the filters again asks again */ }
		foods ??= [];
	}
	/** What each kind can be picked from: the value in the URL (a slug, or a food's name) and what to show. */
	const options = $derived({
		category: categories.map((c) => ({ value: c.slug, name: c.name, count: c.count })),
		tag: tags.map((c) => ({ value: c.slug, name: c.name, count: c.count })),
		tool: tools.map((c) => ({ value: c.slug, name: c.name, count: c.count })),
		food: (foods ?? []).map((f) => ({ value: f.name, name: f.name, count: f.count }))
	});
	const picked = (k: Kind) => filters[LIST[k]];
	const nameOf = (k: Kind, v: string) => options[k].find((o) => o.value.toLowerCase() === v.toLowerCase())?.name ?? v;
	const limits = $derived(NUTRIENTS.flatMap((k) => (['min', 'max'] as const).flatMap((side) => {
		const n = filters.nutrition[k]?.[side];
		return n == null ? [] : [{ param: limitParam(side, k), label: `${nutrientLabel(k)} ${side === 'min' ? '≥' : '≤'} ${n} ${nutrientUnit(k)}` }];
	})));
	/** The limits people cook by; the address takes any (see /api/docs). */
	const LIMITS: ['min' | 'max', Nutrient][] = [['max', 'calories'], ['min', 'protein'], ['max', 'carbohydrate'], ['max', 'fat'], ['max', 'sodium'], ['min', 'fiber']];
	const limitLabel = (side: 'min' | 'max', k: Nutrient) => (side === 'min' ? t('{nutrient} at least', { nutrient: nutrientLabel(k) }) : t('{nutrient} at most', { nutrient: nutrientLabel(k) }));
	const activeCount = $derived(KINDS.reduce((n, k) => n + picked(k).length, 0) + (filters.diet ? 1 : 0) + filters.without.length + limits.length);
	const toggleWithout = (a: Allergen) => onsetlist('without', filters.without.includes(a) ? filters.without.filter((x) => x !== a) : [...filters.without, a]);
	let showFilters = $state(false);
	let adding = $state<Record<Kind, string>>({ category: '', tag: '', tool: '', food: '' });

	const toggle = (k: Kind, v: string) => onsetlist(k, picked(k).includes(v) ? picked(k).filter((x) => x !== v) : [...picked(k), v]);
	function add(k: Kind) {
		const typed = adding[k].trim().toLowerCase();
		const hit = options[k].find((o) => o.name.toLowerCase() === typed || o.value.toLowerCase() === typed);
		adding[k] = '';
		if (hit && !picked(k).includes(hit.value) && picked(k).length < MAX_FILTER) onsetlist(k, [...picked(k), hit.value]);
	}
</script>

<div class="chips bleed">
	<button class="chip" aria-pressed={!filtered} onclick={onclear}>{t('All')}</button>
	{#if person}
		<button class="chip on" onclick={() => onparam('favorites', null)} aria-label={t('Stop showing {name}’s favorites', { name: person.name })}><Icon name="heart" size={14} /> {t('{name}’s favorites', { name: person.name })} <Icon name="x" size={14} /></button>
	{:else}
		<button class="chip" aria-pressed={filters.favorites} onclick={() => onparam('favorites', filters.favorites ? null : '1')}><Icon name="heart" size={14} /> {t('Favorites')}</button>
	{/if}
	<button class="chip" aria-pressed={showFilters} aria-expanded={showFilters} aria-controls="filters" onclick={() => { showFilters = !showFilters; if (showFilters) void loadFoods(); }}><Icon name="list" size={14} /> {activeCount ? t('Filters ({n})', { n: activeCount }) : t('Filters')}</button>
	{#each categories as c}
		<button class="chip" aria-pressed={filters.categories.includes(c.slug)} onclick={() => toggle('category', c.slug)}>{c.name}</button>
	{/each}
	{#if filters.diet}<button class="chip on" onclick={() => onparam('diet', null)} aria-label={t('Remove filter {name}', { name: dietLabel(filters.diet) })}>{dietLabel(filters.diet)} <Icon name="x" size={14} /></button>{/if}
	{#each filters.without as a (a)}
		{#if (ALLERGENS as readonly string[]).includes(a)}<button class="chip on" onclick={() => toggleWithout(a as Allergen)} aria-label={t('Remove filter {name}', { name: t('Without {allergen}', { allergen: allergenLabel(a as Allergen) }) })}>{t('Without {allergen}', { allergen: allergenLabel(a as Allergen) })} <Icon name="x" size={14} /></button>{/if}
	{/each}
	{#each limits as l (l.param)}<button class="chip on" onclick={() => onparam(l.param, null)} aria-label={t('Remove filter {name}', { name: l.label })}>{l.label} <Icon name="x" size={14} /></button>{/each}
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
			<fieldset class="fgroup stack" aria-label={kindLabel(k)}>
				<div class="spread">
					<legend class="eyebrow">{kindLabel(k)}</legend>
					{#if chosen.length > 1}
						<div class="seg" role="group" aria-label={t('Match')}>
							<button type="button" aria-pressed={!filters[ALL[k]]} onclick={() => onparam(`${k}Mode`, null)}>{t('Any')}</button>
							<button type="button" aria-pressed={filters[ALL[k]]} onclick={() => onparam(`${k}Mode`, 'all')}>{t('All')}</button>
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
				{:else}<span class="muted small">{k === 'food' && !foods ? t('Loading…') : '—'}</span>{/if}
			</fieldset>
		{/each}
		<fieldset class="fgroup stack">
			<legend class="eyebrow">{t('Diet')}</legend>
			<select class="select sm" aria-label={t('Diet')} value={filters.diet ?? ''} onchange={(e) => onparam('diet', e.currentTarget.value || null)}>
				<option value="">{t('Any diet')}</option>
				{#each DIETS.filter((d) => d !== 'meat') as d (d)}<option value={d}>{dietLabel(d)}</option>{/each}
			</select>
		</fieldset>
		<fieldset class="fgroup stack wide">
			<legend class="eyebrow">{t('Leave out')}</legend>
			<div class="row" style="gap:6px">
				{#each ALLERGENS as a (a)}<button type="button" class="chip sm-chip" aria-pressed={filters.without.includes(a)} onclick={() => toggleWithout(a)}>{allergenLabel(a)}</button>{/each}
			</div>
			<span class="muted small">{t('Worked out from the ingredient names, not from labels: check the packaging when it matters.')}</span>
			<span class="muted small">{t('Recipes with ingredients Ladlewell doesn’t recognise are left out of the diet and allergen filters.')}</span>
		</fieldset>
		<fieldset class="fgroup stack wide">
			<legend class="eyebrow">{t('Nutrition per serving')}</legend>
			<div class="limits">
				{#each LIMITS as [side, k] (side + k)}
					<label class="field"><span>{limitLabel(side, k)} ({nutrientUnit(k)})</span>
						<input class="input" type="number" min="0" step="any" inputmode="decimal" value={filters.nutrition[k]?.[side] ?? ''} onchange={(e) => onparam(limitParam(side, k), positive(e.currentTarget.value) == null ? null : e.currentTarget.value)} />
					</label>
				{/each}
			</div>
			<span class="muted small">{t('Recipes whose nutrition isn’t known are left out.')}</span>
		</fieldset>
		{#if people.length}
			<fieldset class="fgroup stack">
				<legend class="eyebrow">{t('Whose favorites')}</legend>
				<select class="select sm" aria-label={t('Whose favorites')} value={person?.username ?? (filters.favorites ? '1' : '')} onchange={(e) => onparam('favorites', e.currentTarget.value || null)}>
					<option value="">{t('Anyone’s recipes')}</option>
					<option value="1">{t('My favorites')}</option>
					{#each people as p (p.id)}<option value={p.username}>{t('{name}’s favorites', { name: p.name })}</option>{/each}
				</select>
				{#if person}<span class="muted small">{t('Stars show {name}’s ratings.', { name: person.name })}</span>{/if}
			</fieldset>
		{/if}
		{#if activeCount}<button type="button" class="btn sm ghost clearall" onclick={onclear}>{t('Clear filters')}</button>{/if}
	</div>
{/if}

<style>
	.chips { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding-block: 2px; }
	.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; padding: 16px; }
	.fgroup { border: 0; margin: 0; padding: 0; gap: 8px; min-width: 0; }
	.fgroup legend { float: left; padding: 0; }
	.addf .input { min-height: 36px; padding: 4px 10px; }
	.sm-chip { height: 28px; font-size: 13px; }
	@media (pointer: coarse) { .sm-chip { height: 36px; } .seg button { padding: 7px 14px; } .addf .input { min-height: 44px; } }
	.limits { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
	.limits .field { align-content: end; }
	.limits .input { min-height: 40px; padding: 4px 10px; }
	.wide { grid-column: 1 / -1; }
	.clearall { justify-self: start; align-self: end; }
	.seg { display: inline-flex; border: 1px solid var(--line-strong); border-radius: 999px; overflow: hidden; }
	.seg button { border: 0; background: none; padding: 2px 10px; font-size: 12px; cursor: pointer; color: var(--muted); }
	.seg button[aria-pressed='true'] { background: var(--text); color: var(--surface); }
</style>
