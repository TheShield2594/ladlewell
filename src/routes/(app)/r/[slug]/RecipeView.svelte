<script lang="ts">
	import type { PageProps } from './$types';
	import { copyText } from '$lib/plain-http';
	import { enhance } from '$lib/enhance.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import Toast from '$lib/components/Toast.svelte';
	import Stars from '$lib/components/Stars.svelte';
	import RecipeAttachments from '$lib/components/RecipeAttachments.svelte';
	import RecipeJournal from '$lib/components/RecipeJournal.svelte';
	import RecipeSwitches from '$lib/components/RecipeSwitches.svelte';
	import SubRecipeChoices from '$lib/components/SubRecipeChoices.svelte';
	import ScalePanel from '$lib/components/ScalePanel.svelte';
	import RepeatFields from '$lib/components/RepeatFields.svelte';
	import RecipeAssistant from '$lib/components/RecipeAssistant.svelte';
	import { photoSources } from '$lib/photo';
	import { convertText } from '$lib/convert-text';
	import { cleanScale, nextScale, scaleFromHash, withScale } from '$lib/scaling';
	import { formatMinutes, formatSeconds, ingredientColumns, formatQuantity, convertible, physicalOf, isoDate, substitutesOf, termSlug, webUrl, type UnitSystem } from '$lib/format';
	import { onMount, untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { keepCookMode, rememberRecipe } from '$lib/pwa.svelte';
	import { overlay } from '$lib/overlay';
	import { goBack } from '$lib/back';
	import { MEALS } from '$lib/types';
	import { page } from '$app/state';
	import { t, tn, locale } from '$lib/i18n';
	import { allergenLabel, dietLabel } from '$lib/diet-labels';
	import { nutrientLabel } from '$lib/nutrient-labels';
	import { NUTRIENTS, formatMoney, formatNutrient } from '$lib/costing';

	let { data, form }: Pick<PageProps, 'data' | 'form'> = $props();
	const r = $derived(data.recipe);

	const slug = $derived(r.slug);
	let factor = $state(1);
	// Kept in the address, so coming back from cook mode or a link from the meal plan shows the same amounts.
	const readScale = () => { factor = scaleFromHash(location.hash); };
	$effect(() => { void slug; readScale(); });
	function setScale(n: number) {
		factor = cleanScale(n);
		const u = new URL(location.href);
		u.hash = withScale('', factor);
		history.replaceState(history.state, '', u);
	}
	const scale = $derived(r.settings.disableAmounts ? 1 : factor);
	const servings = $derived(r.servings ? Math.round(r.servings * scale * 100) / 100 : 0);
	const setServings = (n: number) => setScale(Math.max(1, n) / r.servings!);
	const cookHref = $derived(withScale(`/r/${r.slug}/cook`, scale));
	let units = $state<UnitSystem>('original');
	onMount(() => { units = (localStorage.getItem('units') as UnitSystem) || 'original'; });
	// Listed on the offline page while this recipe's copy is saved on the device.
	$effect(() => rememberRecipe(r.slug, r.name));
	$effect(() => keepCookMode(r.slug, r.updatedAt));
	function setUnits(u: UnitSystem) { units = u; localStorage.setItem('units', u); }
	const unknownFoods = $derived([...new Set([...(r.unknownFoods?.allergens ?? []), ...(r.unknownFoods?.diet ?? [])])]);
	const hasConvertible = $derived(r.ingredients.some((i) => convertible(i.unit, physicalOf(i.meta))) || [r.cookTemp ?? '', ...r.steps.map((s) => s.text)].some((s) => convertText(s, 'metric') !== s || convertText(s, 'us') !== s));
	let madeOpen = $state(false);
	let editingEntry = $state<string | null>(null);
	const landscape = $derived(!!r.settings.landscapeView && !!r.image);
	const showAssets = $derived(data.switches.showAssets);
	let checked = $state<Record<number, boolean>>({});
	let panel = $state<'' | 'plan' | 'list' | 'more' | 'settings' | 'scale' | 'ask'>('');
	let planDate = $state(untrack(() => data.today));
	// The reader's today, which can be a day off the server's.
	onMount(() => { if (planDate === data.today) planDate = isoDate(new Date()); });
	const closePanel = () => (panel = '');
	afterNavigate(closePanel);
	let toast = $state('');
	$effect(() => {
		if (form?.listed != null) flash(tn('Added {n} item to your list', 'Added {n} items to your list', form.listed), { list: form.listId });
		else if (form?.planned && (form.times ?? 1) > 1) flash(tn('Planned {n} time', 'Planned {n} times', form.times!));
		else if (form?.planned) flash(t('Planned for {date}', { date: new Date(form.planned + 'T12:00').toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' }) }));
		else if (form?.made) { madeOpen = false; flash(form.used ? tn('Logged, and {n} pantry item updated.', 'Logged, and {n} pantry items updated.', form.used) : t('Logged. Nice cooking!')); }
		else if (form?.settingsSaved) flash(t('Recipe settings saved'));
		else if (form?.assetAdded) flash(t('Attached'));
		else if (form?.actionDone) flash(t('Sent to “{label}”', { label: form.actionDone }));
		else if (form?.actionError) flash(form.actionError, { error: true });
		else if (form?.journalSaved) { editingEntry = null; flash(t('Entry saved')); }
	});
	type ToastExtra = { error?: boolean; /** A list to open from it */ list?: string; /** A link to copy from it */ copy?: string };
	let toastExtra = $state<ToastExtra>({});
	let toastTimer: ReturnType<typeof setTimeout>;
	/** Say something for a moment; with something to press in it, until it's closed. */
	function flash(m: string, extra: ToastExtra = {}) {
		toast = m;
		toastExtra = extra;
		panel = '';
		clearTimeout(toastTimer);
		if (!extra.list && !extra.copy) toastTimer = setTimeout(() => (toast = ''), extra.error ? 6000 : 2600);
	}
	/** Browsers may refuse to copy when the tap was a while ago; pressing the button in the message then works. */
	async function copyShare(token: string) {
		const url = `${page.url.origin}/share/${token}`;
		if (await copyText(url)) flash(t('Share link copied'));
		else flash(t('Couldn’t copy. The link is {url}', { url }), { error: true, copy: token });
	}

	const groups = $derived.by(() => {
		const out: { section: string | null; items: { i: (typeof r.ingredients)[number]; n: number }[] }[] = [];
		r.ingredients.forEach((i, n) => {
			const last = out[out.length - 1];
			if (!last || (i.section ?? null) !== last.section) out.push({ section: i.section ?? null, items: [] });
			out[out.length - 1].items.push({ i, n });
		});
		return out.map((g) => ({ ...g, items: g.items.filter(({ i }) => i.food || i.note || i.originalText) }));
	});
	const scalable = $derived(r.ingredients.filter((i) => i.quantity && (i.food || i.note)));
	const inPantry = $derived(new Map(data.pantry.map((p) => [p.index, p])));
	const pantryAmount = (q: number | null, unit: string | null) => (q == null ? '' : [formatQuantity(q), unit].filter(Boolean).join(' '));
	const minutes = $derived(r.totalMinutes || (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) || null);
	const nutritionLabel = nutrientLabel;
	/** Recipes this one uses without saying how much of them. */
	const wholeBatches = $derived(data.subRecipes.filter((s) => s.assumed).map((s) => s.name));
	const givenNutrition = $derived(!!r.nutrition && Object.values(r.nutrition).some((v) => v));
	const money = (v: number) => formatMoney(v, data.currency, locale());
	const mealLabel = (m: string): string => ({ breakfast: t('Breakfast'), lunch: t('Lunch'), dinner: t('Dinner'), side: t('Side'), dessert: t('Dessert'), snack: t('Snack'), drink: t('Drink') } as Record<string, string>)[m] ?? m;
</script>

{#snippet batches()}{#if wholeBatches.length}{' '}{t('Counts a whole batch of {names}: its yield can’t be compared with the amount used.', { names: new Intl.ListFormat(locale()).format(wholeBatches) })}{#if data.canEdit}{' '}<a href="/r/{r.slug}/ingredients">{t('Set how much')}</a>{/if}{/if}{/snippet}

<svelte:window onhashchange={readScale} />

<svelte:head><title>{r.name} · Ladlewell</title></svelte:head>

<article class="page recipe">
	<div class="bar appbar">
		<a class="icon-btn" href="/" onclick={goBack} aria-label={t('Back to recipes')}><Icon name="back" size={22} /></a>
		<div class="row" style="gap:2px">
			<form method="POST" action="?/favorite" use:enhance>
				<input type="hidden" name="on" value={r.favorite ? '0' : '1'} />
				<button class="icon-btn" aria-label={r.favorite ? t('Remove from favorites') : t('Add to favorites')} aria-pressed={r.favorite}><Icon name="heart" size={22} fill={r.favorite} /></button>
			</form>
			<a class="icon-btn" href="/r/{r.slug}/export" download aria-label={t('Download recipe')}><Icon name="download" size={22} /></a>
			<button class="icon-btn" onclick={() => (panel = panel === 'more' ? '' : 'more')} aria-label={t('More')} aria-expanded={panel === 'more'}>
				<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
			</button>
		</div>
	</div>
	<!-- Outside the bar: on phones its blur would hold the sheet inside it. -->
	{#if panel && panel !== 'ask'}<div class="sheet-veil" onclick={closePanel} role="presentation"></div>{/if}
	<div class="menu-at">
		{#if panel === 'more'}
			<div class="menu card phone-sheet" role="dialog" aria-label={t('More')} use:overlay={{ onclose: closePanel, phoneOnly: true, swipe: true }}>
				{#if data.canEdit}<a href="/r/{r.slug}/edit"><Icon name="edit" size={18} /> {t('Edit')}</a>{/if}
				{#if data.canEdit && r.ingredients.length}<a href="/r/{r.slug}/ingredients"><Icon name="list" size={18} /> {t('Parse & link ingredients')}</a>{/if}
				{#if data.canEdit && data.edited}<a href="/r/{r.slug}/history"><Icon name="clock" size={18} /> {t('Edit history')}</a>{/if}
				<form method="POST" action="?/duplicate" use:enhance><button><Icon name="plus" size={18} /> {t('Duplicate')}</button></form>
				<button onclick={() => print()}><Icon name="book" size={18} /> {t('Print')}</button>
				<a href="/r/{r.slug}/pdf" download data-sveltekit-reload><Icon name="download" size={18} /> {t('Download PDF')}</a>
				{#if data.pdfGaps}<p class="small muted" style="padding:0 12px 8px; max-width:260px">{t('The PDF will leave out some letters, because its font doesn’t have them.')}</p>{/if}
				{#if data.canEdit}<button onclick={() => (panel = 'settings')}><Icon name="settings" size={18} /> {t('Recipe settings')}</button>{/if}
				{#if data.share}
					<button onclick={() => copyShare(data.share!)}><Icon name="link" size={18} /> {t('Copy share link')}</button>
					{#if data.canEdit}<form method="POST" action="?/unshare" use:enhance><button><Icon name="x" size={18} /> {t('Stop sharing')}</button></form>{/if}
				{:else if data.canEdit}
					<form method="POST" action="?/share" use:enhance={() => async ({ result, update }) => { if (result.type === 'success' && result.data?.shared) await copyShare(String(result.data.shared)); await update(); }}><button><Icon name="share" size={18} /> {t('Create share link')}</button></form>
				{/if}
				{#each data.actions as a (a.key)}
					{#if a.type === 'post'}
						<form method="POST" action="?/runAction" use:enhance={() => { panel = ''; flash(t('Sending to “{label}”…', { label: a.label })); return async ({ update }) => update({ reset: false }); }}>
							<input type="hidden" name="key" value={a.key} /><input type="hidden" name="scale" value={scale} />
							<button><Icon name="share" size={18} /> {a.label}</button>
						</form>
					{:else}<a href={a.url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={18} /> {a.label}</a>{/if}
				{/each}
				{#if data.canEdit}
					<form method="POST" action="?/delete" use:enhance>
						<button class="danger"><Icon name="trash" size={18} /> {t('Delete')}</button>
					</form>
				{/if}
			</div>
		{:else if panel === 'settings'}
			<div class="menu card settings phone-sheet" role="dialog" aria-label={t('Recipe settings')} use:overlay={{ onclose: closePanel, phoneOnly: true, swipe: true }}>
			<form class="stack" method="POST" action="?/settings" use:enhance>
				<b class="serif">{t('Recipe settings')}</b>
				<RecipeSwitches values={data.switches} />
				<div class="row"><button class="btn sm solid">{t('Save')}</button><button type="button" class="btn sm ghost" onclick={() => (panel = '')}>{t('Close')}</button></div>
			</form>
			</div>
		{/if}
	</div>

	{#if landscape && r.image}<img class="banner" {...photoSources(r.image)} sizes="(max-width: 1180px) 100vw, 1180px" alt={r.name} />{/if}
	<div class="layout" class:landscape>
		<h1>{r.name}</h1>
		<div class="visual">
			{#if !landscape}<div class="plate-big"><Plate src={r.image} alt={r.name} sizes="360px" /></div>{/if}
			<div class="chips">
				{#if minutes}<span class="chip"><Icon name="clock" size={17} />{formatMinutes(minutes, locale())}</span>{/if}
				{#if r.cookTemp}<span class="chip"><Icon name="thermo" size={17} />{convertText(r.cookTemp, units)}</span>{/if}
				<a class="chip cook" href={cookHref}><Icon name="play" size={15} /> {t('Cook')}</a>
			</div>
			<div class="actions">
				<button class="btn sm" aria-expanded={panel === 'plan'} onclick={() => (panel = panel === 'plan' ? '' : 'plan')}><Icon name="calendar" size={16} /> {t('Add to plan')}</button>
				<button class="btn sm" aria-expanded={panel === 'list'} onclick={() => (panel = panel === 'list' ? '' : 'list')}><Icon name="cart" size={16} /> {t('Add to list')}</button>
			</div>
			{#if panel === 'plan'}
				<div class="pop card phone-sheet" role="dialog" aria-label={t('Add to plan')} use:overlay={{ onclose: closePanel, phoneOnly: true, swipe: true }}>
				<form class="stack" method="POST" action="?/plan" use:enhance>
					<h2 class="pop-h">{t('Add to plan')}</h2>
					<label class="field"><span>{t('Day')}</span><input class="input" type="date" name="date" bind:value={planDate} required /></label>
					<label class="field"><span>{t('Meal')}</span>
						<select class="select" name="meal">{#each MEALS as m}<option value={m} selected={m === 'dinner'}>{mealLabel(m)}</option>{/each}</select>
					</label>
					<RepeatFields start={planDate} />
					<input type="hidden" name="scale" value={scale} />
					<button class="btn solid">{t('Plan it')}</button>
				</form>
				</div>
			{:else if panel === 'list'}
				<div class="pop card phone-sheet" role="dialog" aria-label={t('Add to list')} use:overlay={{ onclose: closePanel, phoneOnly: true, swipe: true }}>
				<form class="stack" method="POST" action="?/list" use:enhance>
					<h2 class="pop-h">{t('Add to list')}</h2>
					{#if data.lists.length > 1}
						<label class="field"><span>{t('List')}</span><select class="select" name="list">{#each data.lists as l}<option value={l.id}>{l.name}</option>{/each}</select></label>
					{:else if data.lists.length === 1}<input type="hidden" name="list" value={data.lists[0].id} />{/if}
					<label class="row small"><input type="checkbox" name="skipPantry" value="1" checked /> {t('Skip what’s in my pantry')}</label>
					<SubRecipeChoices subs={data.subRecipes} {scale} />
					<input type="hidden" name="scale" value={scale} />
					<button class="btn solid">{servings ? t('Add for {n}', { n: formatQuantity(servings) }) : t('Add ingredients')}</button>
				</form>
				</div>
			{/if}
		</div>

		<div class="content stack" style="gap:28px">
			<header class="stack" style="gap:12px">
				<div class="row muted small" style="gap:14px">
					<form method="POST" action="?/rate" use:enhance class="row"><Stars value={r.rating} name="rating" /></form>
					{#if r.prepMinutes}<span>{t('Prep {time}', { time: formatMinutes(r.prepMinutes, locale()) })}</span>{/if}
					{#if r.cookMinutes}<span>{t('Cook {time}', { time: formatMinutes(r.cookMinutes, locale()) })}</span>{/if}
					{#if r.settings.locked}<span class="row" style="gap:4px" title={t('Locked')}><Icon name="settings" size={14} /> {t('Locked')}</span>{/if}
				{#if r.lastMade}<span>{t('Last made {date}', { date: new Date(r.lastMade + 'Z').toLocaleDateString(locale()) })}</span>{/if}
				</div>
				{#if r.description}<p class="desc">{r.description}</p>{/if}
				{#if r.tags.length || r.categories.length}
					<div class="row" style="gap:6px">
						{#each r.categories as c}<a class="chip soft sm-chip" href="/?category={encodeURIComponent(termSlug(c))}">{c}</a>{/each}
						{#each r.tags as tag}<a class="chip soft sm-chip" href="/?tag={encodeURIComponent(termSlug(tag))}">#{tag}</a>{/each}
					</div>
				{/if}
			</header>

			{#if r.ingredients.length}
				<section class="stack" style="gap:6px">
					<div class="spread wrap">
						<h2>{t('Ingredients')}</h2>
						<div class="row" style="gap:8px">
						{#if hasConvertible}
							<select class="select units" value={units} onchange={(e) => setUnits(e.currentTarget.value as UnitSystem)} aria-label={t('Units')}>
								<option value="original">{t('As written')}</option><option value="metric">{t('Metric')}</option><option value="us">{t('US')}</option>
							</select>
						{/if}
						{#if r.servings && !r.settings.disableAmounts}
							<div class="stepper" role="group" aria-label={t('Servings')}>
								<button onclick={() => setServings(servings - 1)} aria-label={t('Fewer servings')}><Icon name="minus" size={16} /></button>
								<span aria-live="polite" aria-atomic="true"><b>{formatQuantity(servings)}</b> {r.yieldText && !/^\d+(\.\d+)?$/.test(r.yieldText) ? r.yieldText.replace(/^[\d.\s]+/, '') || t('servings') : t('servings')}</span>
								<button onclick={() => setServings(servings + 1)} aria-label={t('More servings')}><Icon name="plus" size={16} /></button>
							</div>
						{:else if !r.settings.disableAmounts && scalable.length}
							<div class="stepper" role="group" aria-label={t('Amounts')}>
								<button onclick={() => setScale(nextScale(factor, false))} aria-label={t('Make less')}><Icon name="minus" size={16} /></button>
								<span aria-live="polite" aria-atomic="true"><b>{formatQuantity(factor)}×</b></span>
								<button onclick={() => setScale(nextScale(factor, true))} aria-label={t('Make more')}><Icon name="plus" size={16} /></button>
							</div>
						{/if}
						{#if !r.settings.disableAmounts && scalable.length}
							<button class="btn sm" aria-expanded={panel === 'scale'} onclick={() => (panel = panel === 'scale' ? '' : 'scale')}>{t('Scale…')}</button>
						{/if}
						</div>
					</div>
					{#if panel === 'scale'}
						<div class="pop scale-pop card phone-sheet" role="dialog" aria-label={t('Scale the recipe')} use:overlay={{ onclose: closePanel, phoneOnly: true, swipe: true }}>
							<ScalePanel ingredients={scalable} servings={r.servings ?? null} {scale} {units} onscale={setScale} onclose={closePanel} />
						</div>
					{/if}
					{#each groups as g}
						{#if g.section}<h3 class="section">{g.section}</h3>{/if}
						<ul class="ings">
							{#each g.items as { i, n }}
								{@const c = ingredientColumns(i, scale, units)}
								{@const subs = substitutesOf(i)}
								{@const p = inPantry.get(n)}
								<li>
									<label class="leader" class:done={checked[n]}>
										<input type="checkbox" bind:checked={checked[n]} />
										<span class="what">{c.what}{#if i.refSlug} <a class="ref" href="/r/{i.refSlug}" title={t('Open {name}', { name: i.refName })}>↗ {t('recipe')}</a>{/if}{#if subs.length}<span class="subs">{t('or {list}', { list: subs.join(', ') })}</span>{/if}</span>
										{#if p}<span class="have" title={p.have != null ? t('In your pantry: {amount}', { amount: pantryAmount(p.have, p.haveUnit) }) : t('In your pantry')}><Icon name="jar" size={14} /><span class="sr">{t('In your pantry')}</span></span>{/if}
										{#if c.amount}<span class="dots"></span><span class="amt">{c.amount}</span>{/if}
									</label>
								</li>
							{/each}
						</ul>
					{/each}
				</section>
			{/if}

			{#if r.steps.length}
				<section class="stack" style="gap:10px">
					<div class="spread wrap"><h2>{t('Method')}</h2><div class="row" style="gap:8px">{#if data.ai}<button class="btn sm ghost" onclick={() => (panel = 'ask')} aria-haspopup="dialog"><Icon name="sparkle" size={15} /> {t('Ask about this')}</button>{/if}<a class="btn sm" href={cookHref}><Icon name="play" size={14} /> {t('Cook mode')}</a></div></div>
					{#if scale !== 1}<p class="small muted">{t('Amounts written inside the steps stay as they are: go by the ingredient list.')}</p>{/if}
					<ol class="steps">
						{#each r.steps as s, n}
							{#if s.section && s.section !== r.steps[n - 1]?.section}<li class="section-li"><h3 class="section">{s.section}</h3></li>{/if}
							<li class="step">
								<span class="num display">{n + 1}</span>
								<div class="stack" style="gap:8px">
									<p>{convertText(s.text, units)}</p>
									{#if s.ingredients?.length}
										<ul class="uses">{#each s.ingredients as k}{@const ing = r.ingredients[k]}{#if ing}{@const c = ingredientColumns(ing, scale, units)}<li>{c.amount ? `${c.amount} ` : ''}{c.what}</li>{/if}{/each}</ul>
									{/if}
									{#if s.timerSeconds}<a class="chip soft timer" href={withScale(`/r/${r.slug}/cook?step=${n}`, scale)}><Icon name="clock" size={15} /> {t('{time} timer', { time: formatSeconds(s.timerSeconds, locale()) })}</a>{/if}
								</div>
							</li>
						{/each}
					</ol>
				</section>
			{/if}

			{#if r.notes.length}
				<section class="stack" style="gap:10px">
					<h2>{t('Notes')}</h2>
					{#each r.notes as n}<div class="note">{#if n.title}<h3>{n.title}</h3>{/if}<p>{n.text}</p></div>{/each}
				</section>
			{/if}

			{#if data.usedIn.length}
				<p class="small muted">{t('Used in')} {#each data.usedIn as u, k}{k ? ', ' : ''}<a href="/r/{u.slug}">{u.name}</a>{/each}</p>
			{/if}

			{#if r.ingredients.length}
				<section class="stack" style="gap:6px" aria-labelledby="diet-h">
					<h2 id="diet-h">{t('Allergens & diet')}</h2>
					<div class="row" style="gap:6px">
						{#if r.diet !== 'meat' && !r.unknownFoods?.diet.length}<a class="chip soft sm-chip" href="/?diet={r.diet}">{dietLabel(r.diet)}</a>{/if}
						{#each r.allergens as a (a)}<span class="chip soft sm-chip">{allergenLabel(a)}</span>{:else}{#if !r.unknownFoods?.allergens.length}<span class="small muted">{t('No common allergens found')}</span>{/if}{/each}
					</div>
					{#if unknownFoods.length}{@const list = unknownFoods.join(', ')}<p class="small">{#if !r.unknownFoods?.allergens.length}{t('Not recognised: {list}. The diet filter leaves this recipe out until you say what these contain.', { list })}{:else if !r.unknownFoods.diet.length}{t('Not recognised: {list}. The allergen filter leaves this recipe out until you say what these contain.', { list })}{:else}{t('Not recognised: {list}. The diet and allergen filters leave this recipe out until you say what these contain.', { list })}{/if} <a href="/organize?tab=foods">{t('Foods')}</a></p>{/if}
					<p class="small muted">{t('Worked out from the ingredient names, not from labels: check the packaging when it matters.')}</p>
				</section>
			{/if}

			{#if data.estimate.cost}
				{@const c = data.estimate.cost}
				<section class="stack" style="gap:6px" aria-labelledby="cost-h">
					<h2 id="cost-h">{t('Cost')}</h2>
					<p>{#if c.perServing != null}<b>{t('{amount} a serving', { amount: money(c.perServing) })}</b>{' · '}{/if}{t('about {amount} in all', { amount: money(c.total * scale) })}</p>
					<p class="small muted">{t('Estimated from food prices: {n} of {total} ingredients have one.', { n: c.covered, total: data.estimate.lines })}{#if c.covered < data.estimate.lines}{' '}<a href="/organize?tab=foods">{t('Add prices')}</a>{/if}{@render batches()}</p>
				</section>
			{/if}

			{#if givenNutrition && r.nutrition && !r.settings.hideNutrition}
				<section class="stack" style="gap:6px">
					<h2>{t('Nutrition')} <span class="muted small" style="font-family:var(--sans)">{t('per serving')}</span></h2>
					<ul class="ings">
						{#each Object.entries(r.nutrition) as [k, v]}{#if v}<li class="leader"><span>{nutritionLabel(k)}</span><span class="dots"></span><span class="amt">{v}</span></li>{/if}{/each}
					</ul>
				</section>
			{:else if data.estimate.nutrition && !r.settings.hideNutrition}
				{@const n = data.estimate.nutrition}
				<section class="stack" style="gap:6px">
					<h2>{t('Nutrition')} <span class="muted small" style="font-family:var(--sans)">{n.perServing ? t('per serving, estimated') : t('whole recipe, estimated')}</span></h2>
					<ul class="ings">
						{#each NUTRIENTS as k (k)}{#if n.values[k] != null}<li class="leader"><span>{nutritionLabel(k)}</span><span class="dots"></span><span class="amt">{formatNutrient(k, n.values[k]!)}</span></li>{/if}{/each}
					</ul>
					<p class="small muted">{t('Worked out from {n} of {total} ingredients, using the nutrition saved for each food.', { n: n.covered, total: data.estimate.lines })}{#if !data.estimate.cost}{@render batches()}{/if}</p>
				</section>
			{/if}

			{#if Object.keys(r.extras).length}
				<section class="stack" style="gap:6px">
					<h2>{t('Extras')}</h2>
					<ul class="ings extras">
						{#each Object.entries(r.extras) as [k, v] (k)}<li class="leader"><span>{k}</span><span class="dots"></span><span class="amt">{#if /^https?:\/\/\S+$/i.test(v)}<a href={v} target="_blank" rel="noopener noreferrer">{v.replace(/^https?:\/\/(www\.)?/i, '')}</a>{:else}{v}{/if}</span></li>{/each}
					</ul>
				</section>
			{/if}

			{#if r.tools.length}
				<section class="stack" style="gap:8px"><h2>{t('Tools')}</h2><div class="row">{#each r.tools as tool}<span class="chip soft">{tool}</span>{/each}</div></section>
			{/if}

			<RecipeAttachments show={showAssets} assets={data.assets} canEdit={data.canEdit} slug={r.slug} assetError={form?.assetError} />

			{#if r.sourceUrl}{@const source = webUrl(r.sourceUrl)}<p class="small muted">{t('Source:')} {#if source}<a href={source} target="_blank" rel="noopener noreferrer">{new URL(source).hostname.replace(/^www\./, '')}</a>{:else}{r.sourceUrl}{/if}</p>{/if}

			<RecipeJournal bind:open={madeOpen} bind:editing={editingEntry} {scale} {servings} today={data.today} pantry={data.pantry} journal={data.journal} disableComments={r.settings.disableComments} />
		</div>
	</div>
	{#if panel === 'ask'}<RecipeAssistant slug={r.slug} name={r.name} {scale} onclose={closePanel} />{/if}
	{#if toast}
		<Toast error={toastExtra.error} onclose={toastExtra.list || toastExtra.copy ? () => (toast = '') : undefined}>
			{toast}
			{#snippet action()}
				{#if toastExtra.list}<a class="btn sm" href="/lists/{toastExtra.list}">{t('Open the list')}</a>
				{:else if toastExtra.copy}<button class="btn sm" onclick={() => copyShare(toastExtra.copy!)}>{t('Copy share link')}</button>{/if}
			{/snippet}
		</Toast>
	{/if}
</article>

<style>
	.recipe { padding-top: 12px; }
	.bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
	.menu-at { position: relative; }
	.menu { position: absolute; right: 0; top: -2px; z-index: 30; display: grid; padding: 6px; min-width: 210px; }
	.menu a, .menu button { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 0; background: none; border-radius: 8px; text-decoration: none; cursor: pointer; width: 100%; text-align: left; font-size: 15px; }
	.menu a:hover, .menu button:hover { background: color-mix(in srgb, var(--text) 6%, transparent); }
	.menu .danger { color: var(--danger); }
	/* The name comes first, so it's the first thing read out and the first thing on a phone; on wide screens it heads the right column. */
	.layout { display: grid; grid-template-columns: minmax(280px, 400px) 1fr; grid-template-rows: auto 1fr; gap: 12px clamp(24px, 5vw, 64px); align-items: start; }
	.layout:not(.landscape) .visual { grid-column: 1; grid-row: 1 / span 2; }
	.layout:not(.landscape) :is(h1, .content) { grid-column: 2; }
	.layout:not(.landscape) h1 { align-self: end; }
	.banner { display: block; width: 100%; aspect-ratio: 21 / 9; max-height: 420px; object-fit: cover; border-radius: 18px; margin-bottom: 22px; box-shadow: var(--shadow); }
	.layout.landscape { grid-template-columns: 1fr; gap: 18px; }
	.layout.landscape .visual { position: static; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
	.layout.landscape .visual .pop { flex-basis: 100%; }
	.visual { position: sticky; top: 24px; display: grid; gap: 22px; justify-items: center; }
	.plate-big { width: min(100%, 360px); animation: settle 1.1s var(--ease); }
	@keyframes settle { from { transform: rotate(-25deg) scale(0.92); opacity: 0; } }
	.chips { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
	.chip.cook { background: var(--text); color: var(--surface); border-color: var(--text); padding: 0 26px; font-family: var(--serif); }
	.actions { display: flex; gap: 8px; }
	/* The column is its own stacking context: lift it over the click-away veil, or the veil takes the panel's clicks. */
	.visual:has(.pop) { z-index: 41; }
	.pop { position: relative; z-index: 30; padding: 16px; width: min(320px, 100%); }
	.scale-pop { width: min(460px, 100%); margin: 8px 0 12px; }
	.pop-h { display: none; }
	h1 { font-size: clamp(30px, 4.4vw, 46px); }
	.desc { font-family: var(--serif); font-size: 17px; line-height: 1.55; color: var(--ink-2); }
	.sm-chip { height: 28px; font-size: 13px; }
	.stepper { display: flex; align-items: center; gap: 4px; border: 1px solid var(--line-strong); border-radius: 10px; padding: 2px; }
	.stepper button { width: 32px; height: 32px; display: grid; place-items: center; border: 0; background: none; border-radius: 8px; cursor: pointer; }
	.stepper button:hover { background: var(--blush); }
	.stepper span { font-size: 14px; padding: 0 6px; }
	.section { font-size: 15px; font-family: var(--sans); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); margin-top: 14px; }
	.ings { list-style: none; margin: 0; padding: 0; }
	.ings li { border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent); }
	.leader { cursor: pointer; font-family: var(--serif); font-size: 16px; }
	.leader input { appearance: none; width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid var(--line-strong); flex: none; margin: 0 4px 0 0; cursor: pointer; transform: translateY(3px); display: grid; place-items: center; }
	.leader input:checked { background: var(--text); border-color: var(--text); }
	.leader input:checked::after { content: ''; width: 6px; height: 10px; border: solid var(--surface); border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-1px, -1px); }
	.leader.done .what, .leader.done .amt { text-decoration: line-through; color: var(--muted); }
	.steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 22px; }
	.step { display: grid; grid-template-columns: 44px 1fr; gap: 12px; }
	.step p { font-family: var(--serif); font-size: 17px; line-height: 1.6; }
	.num { font-size: 38px; line-height: 1; color: var(--ink-3); }
	.uses { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
	.uses li { font-size: 13px; padding: 3px 10px; border-radius: 999px; background: var(--blush-2, var(--blush)); color: var(--ink-2); }
	.timer { height: 30px; font-size: 13px; justify-self: start; }
	.note { padding: 14px 16px; border: 1px solid color-mix(in srgb, var(--ember) 35%, transparent); background: color-mix(in srgb, var(--ember) 6%, var(--surface)); border-radius: 12px; }
	.note p { white-space: pre-wrap; }
	.units { width: auto; min-height: 36px; padding: 4px 10px; font-size: 14px; }
	.ref { font-family: var(--sans); font-size: 12px; color: var(--ember-text); text-decoration: underline; text-underline-offset: 2px; margin-left: 4px; }
	.settings { min-width: 300px; padding: 16px; }
	.settings .stack { gap: 10px; }
	.extras .amt { white-space: normal; overflow-wrap: anywhere; text-align: right; max-width: 65%; }
	.subs { display: block; font-family: var(--sans); font-size: 13px; color: var(--muted); }
	.have { color: var(--ember-text); display: inline-grid; place-items: center; transform: translateY(2px); }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
	@media (max-width: 900px) {
		.layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
		.layout:not(.landscape) :is(h1, .content, .visual) { grid-column: 1; grid-row: auto; }
		.layout, .visual { gap: 18px; }
		.visual { position: static; margin-top: 6px; }
		.plate-big { width: min(64vw, 42dvh, 320px); }
		h1 { font-size: 30px; }
		.pop-h { display: block; font-size: 22px; }
		.menu a, .menu button { min-height: 48px; font-size: 16px; gap: 14px; }
		.settings .stack { gap: 14px; }
	}
	/* The one thing to do here gets the width; planning and shopping share the row below it. */
	@media (max-width: 640px) {
		.visual { justify-items: stretch; }
		.plate-big { justify-self: center; }
		.visual .chips { justify-content: center; }
		.chip.cook { order: 1; flex: 1 1 100%; height: 50px; border-radius: 10px; justify-content: center; font-size: 18px; letter-spacing: 0.04em; }
		.actions { display: grid; grid-template-columns: 1fr 1fr; }
		.actions .btn { min-height: 44px; padding: 0 8px; }
	}
	@media (pointer: coarse) {
		.sm-chip { height: 34px; }
		.timer { height: 38px; }
		.stepper button { width: 40px; height: 40px; }
		.units { min-height: 44px; }
		.leader { padding-block: 12px; }
	}
	/* Held sideways: the plate goes beside the recipe, as on a wide screen. */
	@media (max-width: 960px) and (max-height: 480px) and (orientation: landscape) {
		.layout:not(.landscape) { grid-template-columns: 240px minmax(0, 1fr); grid-template-rows: auto 1fr; gap: 10px 28px; }
		.layout:not(.landscape) .visual { grid-column: 1; grid-row: 1 / span 2; }
		.layout:not(.landscape) :is(h1, .content) { grid-column: 2; }
		.layout:not(.landscape) .actions { display: grid; }
	}
	/* On paper: one column, the plate small beside the introduction, and none of the controls. */
	@media print {
		.recipe { padding: 0; }
		.bar, .menu-at, .actions, .pop, .chip.cook, .timer, .ref, .have, .units, .leader input,
		.recipe :global(:is(.btn, .assets, form)), .stepper button { display: none !important; }
		.layout.layout { display: flow-root; }
		.visual.visual { position: static; float: right; display: grid; gap: 8px; width: 150px; margin: 0 0 12px 24px; }
		.layout.landscape .visual { float: none; width: auto; margin: 8px 0; justify-items: start; }
		.plate-big { width: 130px; animation: none; }
		.banner { max-height: 200px; margin-bottom: 14px; }
		.content.content { display: block; }
		.content > :global(* + *) { margin-top: 22px; }
		h1 { font-size: 30px; margin-bottom: 10px; }
		.stepper { border: 0; padding: 0; }
		/* What's ticked off is for today's cooking, not for the page in the folder. */
		.leader.done .what, .leader.done .amt { text-decoration: none; color: inherit; }
		.leader { padding-block: 4px; }
		.ings li, .step, .note { break-inside: avoid; }
	}
</style>
