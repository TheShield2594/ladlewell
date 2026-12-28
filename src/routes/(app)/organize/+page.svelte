<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { enhance } from '$lib/enhance.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { t, tn } from '$lib/i18n';
	import { centerCurrent } from '$lib/center-current';
	let { data, form } = $props();
	let filter = $state(untrack(() => data.q));
	/** Foods are searched and paged on the server: a library can have thousands. The other tabs filter what's here. */
	const foodsAt = (q: string, page: number) => `?${new URLSearchParams({ tab: 'foods', ...(q ? { q } : {}), ...(page > 1 ? { page: String(page) } : {}) })}`;
	let searching: ReturnType<typeof setTimeout>;
	function onFilter() {
		clearTimeout(searching);
		if (data.tab === 'foods') searching = setTimeout(() => goto(foodsAt(filter.trim(), 1), { keepFocus: true, noScroll: true, replaceState: true }), 220);
	}
	// A link, another tab, or Back: the box shows what the address says. A search still being typed isn't one.
	afterNavigate(({ from, to, type }) => {
		if (type === 'popstate' || type === 'link' || from?.url.searchParams.get('tab') !== to?.url.searchParams.get('tab')) { clearTimeout(searching); filter = data.q; }
	});
	let merging = $state<string | null>(null);
	const tabs = $derived([
		{ id: 'categories', label: t('Categories') },
		{ id: 'tags', label: t('Tags') },
		{ id: 'tools', label: t('Tools') },
		{ id: 'foods', label: t('Foods & aisles') },
		{ id: 'units', label: t('Units') },
		{ id: 'aisles', label: t('Aisles') }
	]);
	/** The library filter each kind of term goes by. */
	const FILTER: Record<string, string> = { categories: 'category', tags: 'tag', tools: 'tool' };
	let open = $state<string | null>(null);
	const joined = (a: string[]) => a.join('; ');
	const LANGS: Record<string, string> = { en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', it: 'Italiano', nl: 'Nederlands', pt: 'Português' };
	const colorOf = (name: string | null) => data.labels.find((l) => l.name.toLowerCase() === (name ?? '').toLowerCase())?.color ?? null;
	const match = (s: string) => !filter || s.toLowerCase().includes(filter.toLowerCase());
	const keep = () => ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const submitOnChange = (e: Event) => (e.currentTarget as HTMLInputElement).form?.requestSubmit();
	import { ALLERGENS, DIETS, guessFood, recognised } from '$lib/diet';
	import { allergenLabel, dietLabel } from '$lib/diet-labels';
	import { NUTRIENTS, nutrientUnit } from '$lib/costing';
	import { nutrientLabel } from '$lib/nutrient-labels';
	import type { NutrientValues } from '$lib/costing';
	/** What a USDA lookup found for this food's open editor, to fill in before saving. */
	const foundFor = (name: string) =>
		form && 'lookupFor' in form && form.lookupFor === name && 'lookup' in form && form.lookup && typeof form.lookup === 'object'
			? (form.lookup as { description: string; per100g: NutrientValues; gramsEach: number | null })
			: null;
	/** Foods whose allergens are being set by hand in the open editor (starts as whether the record sets them). */
	let allergensByHand = $state<Record<string, boolean>>({});
	/** What the names alone say, without what the record sets by hand (the names the server reads too). */
	const nameKnown = (f: { name: string; plural: string | null; aliases: string[] }) => [f.name, f.plural ?? '', ...f.aliases].some((n) => n && recognised(n));
	const fromNames = (f: { name: string; plural: string | null; aliases: string[] }) => guessFood([f.name, f.plural ?? '', ...f.aliases].filter(Boolean).join(' ; '));
</script>

<svelte:head><title>{t('Organize')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:20px;max-width:900px">
	<div class="stack" style="gap:6px">
		<h1>{t('Organize')}</h1>
		<p class="muted">{t('Tidy what importing leaves behind. Rename to fix spelling; give two things the same name to merge them. Changes reach every recipe, list and the pantry.')}</p>
	</div>
	<nav class="subnav bleed" use:centerCurrent={data.tab}>{#each tabs as tab}<a href="?tab={tab.id}" class:on={data.tab === tab.id} aria-current={data.tab === tab.id ? 'page' : undefined} data-sveltekit-noscroll>{tab.label}</a>{/each}</nav>
	<input class="input" bind:value={filter} oninput={onFilter} placeholder={t('Filter…')} aria-label={t('Filter')} />
	{#if form?.done}<p class="ok small" role="status">{form.done}</p>{/if}
	{#if form?.error}<p class="err small" role="alert">{form.error}</p>{/if}
	{#if !data.allowed}<p class="note small">{['categories', 'tags', 'tools'].includes(data.tab) ? t('You can look, but changing categories, tags and tools needs the Organize permission. Ask an admin or your household’s manager.') : t('You can look, but changing foods, units and aisles needs the Manage data permission. Ask an admin or your household’s manager.')}</p>{/if}
	<fieldset class="plain" disabled={!data.allowed}>

	{#if data.terms.length || ['categories', 'tags', 'tools'].includes(data.tab)}
		<ul class="rows card pane">
			{#each data.terms.filter((x) => match(x.name)) as term (term.id)}
				<li>
					<form method="POST" action="?/renameTerm" use:enhance={keep} class="grow">
						<input type="hidden" name="id" value={term.id} />
						<input class="inline" name="name" value={term.name} onchange={submitOnChange} aria-label={t('Name')} />
					</form>
					<div class="acts">
					<a class="small muted" href="/?{FILTER[data.tab]}={term.slug}">{tn('{n} recipe', '{n} recipes', term.count)}</a>
					{#if merging === term.id}
						<form method="POST" action="?/mergeTerm" use:enhance={() => ({ result, update }) => { if (result.type !== 'error') merging = null; return update(); }} class="row" style="flex-wrap:nowrap">
							<input type="hidden" name="id" value={term.id} />
							<select class="select sm" name="into" required aria-label={t('Merge into…')}><option value="">{t('Merge into…')}</option>{#each data.terms.filter((o) => o.id !== term.id) as o}<option value={o.id}>{o.name}</option>{/each}</select>
							<button class="btn sm">{t('Merge')}</button>
						</form>
					{:else}
						<button class="btn sm ghost" onclick={() => (merging = term.id)}>{t('Merge')}</button>
					{/if}
					<form method="POST" action="?/deleteTerm" use:enhance={({ cancel }) => { if (!confirm(t('Delete “{name}”? Recipes keep everything else.', { name: term.name }))) cancel(); }}>
						<input type="hidden" name="id" value={term.id} /><button class="icon-btn" aria-label={t('Delete {name}', { name: term.name })}><Icon name="trash" size={16} /></button>
					</form>
					</div>
				</li>
			{:else}
				<li class="muted">{t('Nothing here yet.')}</li>
			{/each}
		</ul>
	{:else}
		{#if data.tab !== 'aisles' || !data.labels.length}
			<form method="POST" action="?/seed" use:enhance={keep} class="seed row small">
				<span>{t('Start from common foods, units and aisles in')}</span>
				<select class="select sm" name="lang" aria-label={t('Language')}>{#each data.seedLanguages as l}<option value={l} selected={l === data.locale}>{LANGS[l] ?? l}</option>{/each}</select>
				<label class="row"><input type="checkbox" name="foods" checked={data.tab !== 'units'} /> {t('Foods')}</label>
				<label class="row"><input type="checkbox" name="units" checked={data.tab !== 'foods'} /> {t('Units')}</label>
				<button class="btn sm">{t('Add defaults')}</button>
			</form>
		{/if}
		{#if data.tab === 'foods'}
			<datalist id="aisles">{#each data.aisles as a}<option value={a}></option>{/each}</datalist>
			<ul class="rows card pane">
				{#each data.foods as f (f.name)}
					<li class="wrap">
						<span class="swatch" style:background={colorOf(f.label)} aria-hidden="true"></span>
						<form method="POST" action="?/renameText" use:enhance={keep} class="grow">
							<input type="hidden" name="column" value="food" /><input type="hidden" name="from" value={f.name} />
							<input class="inline" name="to" value={f.name} onchange={submitOnChange} aria-label={t('Food name')} />
						</form>
						{#if f.onHand}<span class="chip soft tiny">{t('on hand')}</span>{/if}
						<span class="small muted">{tn('{n} recipe', '{n} recipes', f.recipes)}</span>
						<form method="POST" action="?/aisle" use:enhance={keep}>
							<input type="hidden" name="food" value={f.name} />
							<input class="input aisle" name="aisle" list="aisles" value={f.label ?? ''} placeholder={t('Aisle: automatic')} onchange={submitOnChange} aria-label={t('Aisle for {name}', { name: f.name })} />
						</form>
						<button class="icon-btn" onclick={() => (open = open === `f:${f.name}` ? null : `f:${f.name}`)} aria-expanded={open === `f:${f.name}`} aria-label={t('More about {name}', { name: f.name })}><Icon name="edit" size={16} /></button>
						{#if open === `f:${f.name}`}
							<form method="POST" action="?/food" use:enhance={keep} class="details">
								<input type="hidden" name="name" value={f.name} />
								<label class="field"><span>{t('Plural')}</span><input class="input" name="plural" value={f.plural ?? ''} placeholder={t('e.g. tomatoes')} /></label>
								<label class="field"><span>{t('Also called')}</span><input class="input" name="aliases" value={joined(f.aliases)} placeholder={t('Separate with ;')} /><input type="hidden" name="aliasesWas" value={joined(f.aliases)} /></label>
								<label class="field wide"><span>{t('Substitutes')}</span><input class="input" name="substitutes" value={joined(f.substitutes)} placeholder={t('e.g. Greek yogurt; crème fraîche')} /><input type="hidden" name="substitutesWas" value={joined(f.substitutes)} /></label>
								<label class="row small"><input type="checkbox" name="onHand" checked={f.onHand} /> {t('Always on hand: leave it off shopping lists')}</label>
								<label class="field"><span>{t('Diet')}</span>
									<select class="select" name="diet">
										<option value="">{nameKnown(f) ? t('From the name ({diet})', { diet: dietLabel(fromNames(f).diet) }) : t('Not recognised from its name')}</option>
										{#each DIETS as d (d)}<option value={d} selected={f.diet === d}>{dietLabel(d)}</option>{/each}
									</select>
								</label>
								<fieldset class="allergens wide">
									<label class="row small"><input type="checkbox" name="allergensSet" checked={allergensByHand[f.name] ?? f.allergens !== null} onchange={(e) => (allergensByHand[f.name] = e.currentTarget.checked)} /> {t('Set its allergens by hand')}</label>
									{#if allergensByHand[f.name] ?? f.allergens !== null}
										<div class="row" style="gap:4px 12px">
											{#each ALLERGENS as a (a)}<label class="row small"><input type="checkbox" name="allergen" value={a} checked={f.profile.allergens.includes(a)} /> {allergenLabel(a)}</label>{/each}
										</div>
									{:else}
										<span class="small muted">{fromNames(f).allergens.length ? t('From the name: {list}', { list: fromNames(f).allergens.map(allergenLabel).join(', ') }) : nameKnown(f) ? t('From the name: none') : t('Not recognised from its name')}</span>
									{/if}
								</fieldset>
								<details class="costing wide" open={!!(f.price || f.per100g || form?.lookupFor === f.name)}>
									<summary class="small">{t('Price & nutrition')}</summary>
									<p class="small muted">{t('Used to estimate what a recipe costs and its nutrition when the recipe doesn’t say.')}</p>
									<div class="row small price">
										<label class="row">{t('Costs')} <input class="input num" name="priceAmount" inputmode="decimal" value={f.price?.amount ?? ''} placeholder="0.00" aria-label={t('Price in {currency}', { currency: data.currency })} /> {data.currency}</label>
										<label class="row">{t('for')} <input class="input num" name="priceQuantity" inputmode="decimal" value={f.price?.quantity ?? ''} placeholder="1" aria-label={t('Quantity')} /></label>
										<input class="input unit" name="priceUnit" value={f.price?.unit ?? ''} placeholder={t('unit, e.g. kg')} aria-label={t('Unit (empty: each)')} />
									</div>
									<div class="row small">
										<label class="row">{t('One weighs')} <input class="input num" name="gramsEach" inputmode="decimal" value={foundFor(f.name)?.gramsEach && !f.gramsEach ? foundFor(f.name)!.gramsEach : (f.gramsEach ?? '')} /> g</label>
										<label class="row">{t('1 ml weighs')} <input class="input num" name="gramsPerMl" inputmode="decimal" value={f.gramsPerMl ?? ''} placeholder="1" /> g</label>
									</div>
									<fieldset class="nutrients">
										<legend class="small">{t('Nutrition per 100 g')}</legend>
										{#each NUTRIENTS as k (k)}
											<label class="row small"><span>{nutrientLabel(k)}</span><input class="input num" name="n_{k}" inputmode="decimal" value={foundFor(f.name) ? (foundFor(f.name)!.per100g[k] ?? '') : (f.per100g?.[k] ?? '')} /> {nutrientUnit(k)}</label>
										{/each}
									</fieldset>
									<div class="row small">
										<button class="btn sm" formaction="?/lookupFood">{t('Look up nutrition')}</button>
										{#if foundFor(f.name)}<span class="ok" role="status">{t('Found “{name}” at USDA. Check the values, then save.', { name: foundFor(f.name)!.description })}</span>{/if}
										{#if form?.lookupFor === f.name && form?.lookupError}<span class="err" role="alert">{form.lookupError}</span>{/if}
									</div>
								</details>
								<div class="row">
									<button class="btn sm solid">{t('Save')}</button>
									{#if f.record}<button class="btn sm ghost" formaction="?/forgetFood">{t('Clear details')}</button>{/if}
								</div>
							</form>
						{/if}
					</li>
				{:else}
					<li class="muted">{data.q ? t('Nothing found') : t('No foods yet.')}</li>
				{/each}
			</ul>
			{#if data.pages > 1}
				<nav class="row pager" aria-label={t('Foods')}>
					{#if data.page > 1}<a class="btn sm" href={foodsAt(data.q, data.page - 1)}>{t('Previous')}</a>{/if}
					<span class="small muted">{data.page} / {data.pages}</span>
					{#if data.page < data.pages}<a class="btn sm" href={foodsAt(data.q, data.page + 1)}>{t('Next')}</a>{/if}
				</nav>
			{/if}
		{:else if data.tab === 'units'}
			<ul class="rows card pane">
				{#each data.units.filter((u) => match(u.name) || u.aliases.some(match) || match(u.abbreviation ?? '')) as u (u.name)}
					<li class="wrap">
						<form method="POST" action="?/renameText" use:enhance={keep} class="grow">
							<input type="hidden" name="column" value="unit" /><input type="hidden" name="from" value={u.name} />
							<input class="inline" name="to" value={u.name} onchange={submitOnChange} aria-label={t('Unit name')} />
						</form>
						{#if u.abbreviation}<span class="small muted">{u.abbreviation}</span>{/if}
						<span class="small muted">{tn('{n} use', '{n} uses', u.uses)}</span>
						<button class="icon-btn" onclick={() => (open = open === `u:${u.name}` ? null : `u:${u.name}`)} aria-expanded={open === `u:${u.name}`} aria-label={t('More about {name}', { name: u.name })}><Icon name="edit" size={16} /></button>
						{#if open === `u:${u.name}`}
							<form method="POST" action="?/unit" use:enhance={keep} class="details">
								<input type="hidden" name="name" value={u.name} />
								<label class="field"><span>{t('Plural')}</span><input class="input" name="plural" value={u.plural ?? ''} placeholder={t('e.g. cups')} /></label>
								<label class="field"><span>{t('Abbreviation')}</span><input class="input" name="abbreviation" value={u.abbreviation ?? ''} placeholder={t('e.g. tbsp')} /></label>
								<label class="field wide"><span>{t('Also called')}</span><input class="input" name="aliases" value={joined(u.aliases)} placeholder={t('Separate with ;')} /><input type="hidden" name="aliasesWas" value={joined(u.aliases)} /></label>
								<label class="row small"><input type="checkbox" name="useAbbreviation" checked={u.useAbbreviation} /> {t('Show the abbreviation')}</label>
								<label class="row small"><input type="checkbox" name="fraction" checked={u.fraction} /> {t('Show amounts as fractions (½ rather than 0.5)')}</label>
								<div class="row">
									<button class="btn sm solid">{t('Save')}</button>
									{#if u.record}<button class="btn sm ghost" formaction="?/forgetUnit">{t('Clear details')}</button>{/if}
								</div>
							</form>
						{/if}
					</li>
				{:else}
					<li class="muted">{t('No units yet.')}</li>
				{/each}
			</ul>
		{:else}
			<p class="small muted">{t('Aisles group shopping lists. Each list can put them in its own store order.')}</p>
			<ul class="rows card pane">
				{#each data.labels.filter((l) => match(l.name)) as l (l.name)}
					<li>
						<form method="POST" action="?/label" use:enhance={keep} class="grow row" style="flex-wrap:nowrap">
							<input type="hidden" name="from" value={l.name} />
							<input type="color" class="color" name="color" value={l.color ?? '#8c8c8c'} onchange={submitOnChange} aria-label={t('Colour for {name}', { name: l.name })} />
							<input class="inline" name="name" value={l.name} onchange={submitOnChange} aria-label={t('Aisle name')} />
						</form>
						<form method="POST" action="?/deleteLabel" use:enhance={({ cancel }) => { if (!confirm(t('Delete “{name}”? Foods and items in it go back to automatic.', { name: l.name }))) cancel(); }}>
							<input type="hidden" name="name" value={l.name} /><button class="icon-btn" aria-label={t('Delete {name}', { name: l.name })}><Icon name="trash" size={16} /></button>
						</form>
					</li>
				{:else}
					<li class="muted">{t('No aisles yet.')}</li>
				{/each}
				<li>
					<form method="POST" action="?/label" use:enhance class="grow row" style="flex-wrap:nowrap">
						<input type="color" class="color" name="color" value="#8c8c8c" aria-label={t('Colour')} />
						<input class="input" name="name" placeholder={t('New aisle')} required aria-label={t('New aisle')} />
						<button class="btn sm">{t('Add')}</button>
					</form>
				</li>
			</ul>
		{/if}
	{/if}
</fieldset>
</div>

<style>
	.plain { border: 0; padding: 0; margin: 0; min-width: 0; display: grid; gap: 20px; }
	.note { padding: 10px 14px; border-radius: 10px; background: var(--surface); }
	.inline { width: 100%; border: 1px solid transparent; background: none; padding: 6px 8px; border-radius: 8px; font-family: var(--serif); font-size: 16px; color: inherit; }
	.inline:hover { border-color: var(--field); }
	.inline:focus { outline: 2px solid transparent; border-color: var(--text); background: var(--surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 45%, transparent); }
	.aisle { width: 170px; min-height: 34px; padding: 4px 10px; font-size: 14px; }
	.select.sm { min-height: 34px; padding: 4px 8px; width: auto; }
	.acts { display: flex; align-items: center; gap: 12px; }
	/* .rows resets padding after .pane in app.css, so restate the side inset here. */
	.rows.card { padding: 8px clamp(12px, 2.5vw, 20px); }
	.wrap { flex-wrap: wrap; }
	.costing { display: grid; gap: 8px; }
	.costing summary { cursor: pointer; }
	.costing .row { gap: 6px 12px; align-items: center; }
	.num { width: 84px; min-height: 34px; padding: 4px 8px; }
	.unit { width: 130px; min-height: 34px; padding: 4px 8px; }
	.nutrients { border: 0; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px 12px; }
	.nutrients label span { flex: 1; }
	.allergens { border: 0; margin: 0; padding: 0; display: grid; gap: 6px; }
	.details { flex-basis: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 8px 4px 12px; }
	.details .wide, .details > .row { grid-column: 1 / -1; }
	.swatch { width: 10px; height: 10px; border-radius: 50%; flex: none; background: var(--line); }
	.color { width: 34px; height: 30px; padding: 0; border: 0; background: none; cursor: pointer; flex: none; }
	.tiny { height: 22px; font-size: 12px; padding: 0 8px; }
	.pager { gap: 12px; justify-content: center; }
	.seed { gap: 8px; align-items: center; }
	@media (max-width: 640px) { .details { grid-template-columns: 1fr; } }
	@media (max-width: 640px) {
		.rows li { flex-wrap: wrap; gap: 2px 10px; }
		/* What a term's name needs comes first: where both don't fit, its count and buttons take a line of their own. */
		.rows li:has(> .acts) > .grow { flex: 1 1 150px; }
		.acts { gap: 10px; margin-left: auto; }
		.rows li:has(.select) > .acts { display: contents; }
		/* Picking what to merge into takes a line of its own. */
		.rows li:has(.select) { flex-wrap: wrap; }
		.rows li:has(.select) form:has(.select) { order: 1; flex: 1 0 100%; }
		.rows li:has(.select) .select { flex: 1; min-width: 0; }
		/* A food's name gets the row; its count and aisle sit under it. */
		.rows li.wrap:has(.aisle) { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto auto; gap: 0 10px; padding-block: 10px; }
		.rows li.wrap:has(.aisle) > .grow { grid-column: 2; }
		.rows li.wrap:has(.aisle) > .icon-btn { grid-column: 4; grid-row: 1; }
		.rows li.wrap:has(.aisle) > .muted { grid-column: 3; grid-row: 1; }
		.rows li.wrap:has(.aisle) > .chip { grid-column: 4; grid-row: 2; }
		.rows li.wrap:has(.aisle) > form:has(.aisle) { grid-column: 2 / 4; grid-row: 2; padding-left: 8px; }
		.rows li.wrap:has(.aisle) > .details { grid-column: 1 / -1; }
		.aisle { width: 100%; }
	}
	@media (pointer: coarse) { .inline { min-height: 40px; } .aisle, .select.sm { min-height: 40px; } }
</style>
