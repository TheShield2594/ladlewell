<script lang="ts">
	import Avatar from '$lib/components/Avatar.svelte';
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import Stars from '$lib/components/Stars.svelte';
	import RecipeSwitches from '$lib/components/RecipeSwitches.svelte';
	import { formatMinutes, ingredientColumns, formatQuantity, convertible, physicalOf, substitutesOf, type UnitSystem } from '$lib/format';
	import { onMount } from 'svelte';
	import { MEALS } from '$lib/types';
	import { page } from '$app/state';
	import { t, tn, locale } from '$lib/i18n';

	let { data, form } = $props();
	const r = $derived(data.recipe);

	let servings = $state(0);
	$effect(() => { servings = r.servings || 0; });
	const scale = $derived(!r.settings.disableAmounts && r.servings && servings ? servings / r.servings : 1);
	let units = $state<UnitSystem>('original');
	onMount(() => { units = (localStorage.getItem('units') as UnitSystem) || 'original'; });
	function setUnits(u: UnitSystem) { units = u; localStorage.setItem('units', u); }
	const hasConvertible = $derived(r.ingredients.some((i) => convertible(i.unit, physicalOf(i.meta))));
	let madeOpen = $state(false);
	let editingEntry = $state<string | null>(null);
	const landscape = $derived(!!r.settings.landscapeView && !!r.image);
	const showAssets = $derived(data.switches.showAssets);
	const entryDay = (at: string) => {
		const d = new Date(at + 'Z');
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	};
	let checked = $state<Record<number, boolean>>({});
	let panel = $state<'' | 'plan' | 'list' | 'more' | 'settings'>('');
	let toast = $state('');
	$effect(() => {
		if (form?.listed != null) flash(tn('Added {n} item to your list', 'Added {n} items to your list', form.listed));
		else if (form?.planned) flash(t('Planned for {date}', { date: new Date(form.planned + 'T12:00').toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' }) }));
		else if (form?.made) { madeOpen = false; flash(form.used ? tn('Logged, and {n} pantry item updated.', 'Logged, and {n} pantry items updated.', form.used) : t('Logged. Nice cooking!')); }
		else if (form?.settingsSaved) flash(t('Recipe settings saved'));
		else if (form?.assetAdded) flash(t('Attached'));
		else if (form?.actionDone) flash(t('Sent to “{label}”', { label: form.actionDone }));
		else if (form?.actionError) flash(form.actionError, true);
		else if (form?.journalSaved) { editingEntry = null; flash(t('Entry saved')); }
	});
	let toastError = $state(false);
	let toastTimer: ReturnType<typeof setTimeout>;
	function flash(m: string, isError = false) { toast = m; toastError = isError; panel = ''; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toast = ''), isError ? 6000 : 2600); }

	const groups = $derived.by(() => {
		const out: { section: string | null; items: { i: (typeof r.ingredients)[number]; n: number }[] }[] = [];
		r.ingredients.forEach((i, n) => {
			const last = out[out.length - 1];
			if (!last || (i.section ?? null) !== last.section) out.push({ section: i.section ?? null, items: [] });
			out[out.length - 1].items.push({ i, n });
		});
		return out.map((g) => ({ ...g, items: g.items.filter(({ i }) => i.food || i.note || i.originalText) }));
	});
	const inPantry = $derived(new Map(data.pantry.map((p) => [p.index, p])));
	const pantryAmount = (q: number | null, unit: string | null) => (q == null ? '' : [formatQuantity(q), unit].filter(Boolean).join(' '));
	/** Four significant figures: 2 g of a kilo bag is 0.002, not 0. */
	const typed = (q: number | null) => (q == null ? '' : String(Number(q.toPrecision(4))));
	const minutes = $derived(r.totalMinutes || (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) || null);
	const shareUrl = $derived(data.share ? `${page.url.origin}/share/${data.share}` : '');
	const nutritionLabel = (k: string): string => ({ calories: t('Calories'), protein: t('Protein'), fat: t('Fat'), saturatedFat: t('Saturated fat'), carbohydrate: t('Carbs'), sugar: t('Sugar'), fiber: t('Fibre'), sodium: t('Sodium'), cholesterol: t('Cholesterol') } as Record<string, string>)[k] ?? k;
	const mealLabel = (m: string): string => ({ breakfast: t('Breakfast'), lunch: t('Lunch'), dinner: t('Dinner'), side: t('Side'), dessert: t('Dessert'), snack: t('Snack'), drink: t('Drink') } as Record<string, string>)[m] ?? m;
</script>

<svelte:head><title>{r.name} · Ladlewell</title></svelte:head>

<article class="page recipe">
	<div class="bar">
		<a class="icon-btn" href="/" aria-label={t('Back to recipes')}><Icon name="back" size={22} /></a>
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
		{#if panel === 'more'}
			<div class="menu card">
				{#if data.canEdit}<a href="/r/{r.slug}/edit"><Icon name="edit" size={18} /> {t('Edit')}</a>{/if}
				{#if data.canEdit && r.ingredients.length}<a href="/r/{r.slug}/ingredients"><Icon name="list" size={18} /> {t('Parse & link ingredients')}</a>{/if}
				<form method="POST" action="?/duplicate" use:enhance><button><Icon name="plus" size={18} /> {t('Duplicate')}</button></form>
				<button onclick={() => print()}><Icon name="book" size={18} /> {t('Print')}</button>
				<a href="/r/{r.slug}/pdf" download data-sveltekit-reload><Icon name="download" size={18} /> {t('Download PDF')}</a>
				{#if data.canEdit}<button onclick={() => (panel = 'settings')}><Icon name="settings" size={18} /> {t('Recipe settings')}</button>{/if}
				{#if data.share}
					<button onclick={() => { navigator.clipboard?.writeText(shareUrl); flash(t('Share link copied')); }}><Icon name="link" size={18} /> {t('Copy share link')}</button>
					{#if data.canEdit}<form method="POST" action="?/unshare" use:enhance><button><Icon name="x" size={18} /> {t('Stop sharing')}</button></form>{/if}
				{:else if data.canEdit}
					<form method="POST" action="?/share" use:enhance><button><Icon name="share" size={18} /> {t('Create share link')}</button></form>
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
					<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm(t('Delete “{name}”? This can’t be undone.', { name: r.name }))) cancel(); }}>
						<button class="danger"><Icon name="trash" size={18} /> {t('Delete')}</button>
					</form>
				{/if}
			</div>
		{:else if panel === 'settings'}
			<form class="menu card stack settings" method="POST" action="?/settings" use:enhance>
				<b class="serif">{t('Recipe settings')}</b>
				<RecipeSwitches values={data.switches} />
				<div class="row"><button class="btn sm solid">{t('Save')}</button><button type="button" class="btn sm ghost" onclick={() => (panel = '')}>{t('Close')}</button></div>
			</form>
		{/if}
	</div>

	{#if landscape}<img class="banner" src={r.image?.startsWith('http') || r.image?.startsWith('/') ? r.image : `/images/${r.image}`} alt={r.name} />{/if}
	<div class="layout" class:landscape>
		<div class="visual">
			{#if !landscape}<div class="plate-big"><Plate src={r.image} alt={r.name} /></div>{/if}
			<div class="chips">
				{#if minutes}<span class="chip"><Icon name="clock" size={17} />{formatMinutes(minutes, locale())}</span>{/if}
				{#if r.cookTemp}<span class="chip"><Icon name="thermo" size={17} />{r.cookTemp}</span>{/if}
				<a class="chip cook" href="/r/{r.slug}/cook">{t('Cook')}</a>
			</div>
			<div class="actions">
				<button class="btn sm" onclick={() => (panel = panel === 'plan' ? '' : 'plan')}><Icon name="calendar" size={16} /> {t('Add to plan')}</button>
				<button class="btn sm" onclick={() => (panel = panel === 'list' ? '' : 'list')}><Icon name="cart" size={16} /> {t('Add to list')}</button>
			</div>
			{#if panel === 'plan'}
				<form class="pop card stack" method="POST" action="?/plan" use:enhance>
					<label class="field"><span>{t('Day')}</span><input class="input" type="date" name="date" value={data.today} required /></label>
					<label class="field"><span>{t('Meal')}</span>
						<select class="select" name="meal">{#each MEALS as m}<option value={m} selected={m === 'dinner'}>{mealLabel(m)}</option>{/each}</select>
					</label>
					<input type="hidden" name="scale" value={scale} />
					<button class="btn solid">{t('Plan it')}</button>
				</form>
			{:else if panel === 'list'}
				<form class="pop card stack" method="POST" action="?/list" use:enhance>
					{#if data.lists.length > 1}
						<label class="field"><span>{t('List')}</span><select class="select" name="list">{#each data.lists as l}<option value={l.id}>{l.name}</option>{/each}</select></label>
					{:else if data.lists.length === 1}<input type="hidden" name="list" value={data.lists[0].id} />{/if}
					<label class="row small"><input type="checkbox" name="skipPantry" value="1" checked /> {t('Skip what’s in my pantry')}</label>
					<input type="hidden" name="scale" value={scale} />
					<button class="btn solid">{servings ? t('Add for {n}', { n: formatQuantity(servings) }) : t('Add ingredients')}</button>
				</form>
			{/if}
		</div>

		<div class="content stack" style="gap:28px">
			<header class="stack" style="gap:12px">
				<h1>{r.name}</h1>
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
						{#each r.categories as c}<a class="chip soft sm-chip" href="/?category={encodeURIComponent(c.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">{c}</a>{/each}
						{#each r.tags as tag}<a class="chip soft sm-chip" href="/?tag={encodeURIComponent(tag.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">#{tag}</a>{/each}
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
							<div class="stepper" aria-label={t('Servings')}>
								<button onclick={() => (servings = Math.max(1, servings - 1))} aria-label={t('Fewer servings')}><Icon name="minus" size={16} /></button>
								<span><b>{formatQuantity(servings)}</b> {r.yieldText && !/^\d+(\.\d+)?$/.test(r.yieldText) ? r.yieldText.replace(/^[\d.\s]+/, '') || t('servings') : t('servings')}</span>
								<button onclick={() => (servings = servings + 1)} aria-label={t('More servings')}><Icon name="plus" size={16} /></button>
							</div>
						{/if}
						</div>
					</div>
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
					<div class="spread"><h2>{t('Method')}</h2><a class="btn sm" href="/r/{r.slug}/cook"><Icon name="play" size={14} /> {t('Cook mode')}</a></div>
					<ol class="steps">
						{#each r.steps as s, n}
							{#if s.section && s.section !== r.steps[n - 1]?.section}<li class="section-li"><h3 class="section">{s.section}</h3></li>{/if}
							<li class="step">
								<span class="num display">{n + 1}</span>
								<div class="stack" style="gap:8px">
									<p>{s.text}</p>
									{#if s.ingredients?.length}
										<ul class="uses">{#each s.ingredients as k}{@const ing = r.ingredients[k]}{#if ing}{@const c = ingredientColumns(ing, scale, units)}<li>{c.amount ? `${c.amount} ` : ''}{c.what}</li>{/if}{/each}</ul>
									{/if}
									{#if s.timerSeconds}<a class="chip soft timer" href="/r/{r.slug}/cook?step={n}"><Icon name="clock" size={15} /> {t('{time} timer', { time: formatMinutes(Math.round(s.timerSeconds / 60), locale()) || `${s.timerSeconds}s` })}</a>{/if}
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

			{#if r.nutrition && !r.settings.hideNutrition}
				<section class="stack" style="gap:6px">
					<h2>{t('Nutrition')} <span class="muted small" style="font-family:var(--sans)">{t('per serving')}</span></h2>
					<ul class="ings">
						{#each Object.entries(r.nutrition) as [k, v]}{#if v}<li class="leader"><span>{nutritionLabel(k)}</span><span class="dots"></span><span class="amt">{v}</span></li>{/if}{/each}
					</ul>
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

			{#if showAssets && (data.assets.length || data.canEdit)}
				<section class="stack assets" style="gap:8px">
					<h2>{t('Attachments')}</h2>
					{#if data.assets.length}
						<ul class="ings">
							{#each data.assets as a (a.id)}
								<li class="leader">
									<a href="/r/{r.slug}/assets/{a.id}?view" target="_blank" rel="noopener">{a.name}</a><span class="dots"></span>
									<span class="amt small">{a.size > 1e6 ? t('{n} MB', { n: (a.size / 1e6).toFixed(1) }) : t('{n} KB', { n: Math.ceil(a.size / 1e3) })}</span>
									<a class="icon-btn" href="/r/{r.slug}/assets/{a.id}" aria-label={t('Download {name}', { name: a.name })}><Icon name="download" size={15} /></a>
									{#if data.canEdit}<form method="POST" action="?/removeAsset" use:enhance={({ cancel }) => { if (!confirm(t('Remove {name}?', { name: a.name }))) cancel(); }}><input type="hidden" name="id" value={a.id} /><button class="icon-btn" aria-label={t('Remove {name}', { name: a.name })}><Icon name="x" size={14} /></button></form>{/if}
								</li>
							{/each}
						</ul>
					{/if}
					{#if data.canEdit}
						<form method="POST" action="?/asset" enctype="multipart/form-data" use:enhance class="row attach">
							<input class="input" type="file" name="file" required aria-label={t('File to attach')} />
							<input class="input" name="name" placeholder={t('Name (optional)')} aria-label={t('Attachment name')} />
							<button class="btn sm">{t('Attach')}</button>
						</form>
						{#if form?.assetError}<p class="small" style="color:var(--danger)">{form.assetError}</p>{/if}
					{/if}
				</section>
			{/if}

			{#if r.sourceUrl}<p class="small muted">{t('Source:')} <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{(() => { try { return new URL(r.sourceUrl).hostname.replace(/^www\./, ''); } catch { return r.sourceUrl; } })()}</a></p>{/if}

			<section class="stack journal" style="gap:12px">
				<div class="spread">
					<h2>{t('Kitchen journal')}</h2>
					<button class="btn sm solid" onclick={() => (madeOpen = !madeOpen)} aria-expanded={madeOpen}><Icon name="check" size={16} /> {t('I made this')}</button>
				</div>
				{#if madeOpen}
					<form method="POST" action="?/made" enctype="multipart/form-data" use:enhance class="card made-form stack">
						<textarea class="textarea" name="body" rows="2" placeholder={t('How did it go? (optional)')}></textarea>
						<label class="row small">{t('Made on')} <input class="input day" type="date" name="day" value={data.today} max={data.today} /></label>
						<label class="row small"><Icon name="image" size={16} /> {t('Photo')} <input type="file" name="photo" accept="image/*" /></label>
						{#if data.pantry.length}
							<fieldset class="use stack">
								<legend class="small">{t('Use from the pantry')}{#if scale !== 1} · {t('for {n}', { n: formatQuantity(servings) })}{/if}</legend>
								{#each data.pantry as p (p.index)}
									{@const amount = p.use == null ? null : p.use * scale}
									<div class="userow small">
										<input type="checkbox" name="pantry" value={p.index} checked={amount != null && amount > 0} disabled={p.have == null} aria-label={t('Use {food} from the pantry', { food: p.pantryFood })} />
										<input type="hidden" name="pid-{p.index}" value={p.pantryId} />
										<span class="grow">{p.pantryFood}<span class="muted">{' · '}{p.have == null ? t('not counted') : t('have {amount}', { amount: pantryAmount(p.have, p.haveUnit) })}</span></span>
										{#if p.have != null}
											<input class="input qty" name="qty-{p.index}" inputmode="decimal" value={typed(amount)} placeholder="0" aria-label={t('Amount of {food} used', { food: p.pantryFood })} />
											<span class="muted unit">{p.haveUnit ?? ''}</span>
										{/if}
									</div>
								{/each}
							</fieldset>
						{/if}
						<button class="btn sm solid" style="justify-self:start">{t('Log it')}</button>
					</form>
				{/if}
				{#if !r.settings.disableComments}
					<form method="POST" action="?/comment" use:enhance class="row" style="flex-wrap:nowrap">
						<input class="input" name="body" placeholder={t('Add a note or tweak for next time…')} aria-label={t('Journal note')} />
						<button class="btn sm">{t('Add')}</button>
					</form>
				{/if}
				{#each data.journal as j (j.id)}
					<div class="entry">
						<span class="dot" class:made={j.kind === 'made'}></span>
						{#if editingEntry === j.id}
							<form method="POST" action="?/editJournal" use:enhance class="stack entry-edit">
								<input type="hidden" name="id" value={j.id} />
								<textarea class="textarea" name="body" rows="2" aria-label={t('Entry text')}>{j.body}</textarea>
								<div class="row">
									<label class="row small">{j.kind === 'made' ? t('Made on') : t('Date')} <input class="input day" type="date" name="day" value={entryDay(j.at)} max={data.today} /></label>
									<button class="btn sm solid">{t('Save')}</button>
									<button type="button" class="btn sm ghost" onclick={() => (editingEntry = null)}>{t('Cancel')}</button>
								</div>
							</form>
						{:else}
							<div class="stack" style="gap:2px;flex:1">
								<span class="small muted">{#if j.who}<Avatar name={j.who} image={j.avatar} size={20} />{' '}{/if}{j.kind === 'made' ? (j.who ? t('{name} made it', { name: j.who }) : t('Made it')) : j.who || j.subject} · {new Date(j.at + 'Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
								{#if j.body}<p>{j.body}</p>{:else if j.subject && j.kind !== 'made'}<p>{j.subject}</p>{/if}
								{#if j.image}<a href="/images/{j.image}" target="_blank"><img class="jphoto" src="/images/{j.image}" alt={t('How it turned out')} loading="lazy" /></a>{/if}
							</div>
							{#if j.canChange}
								<button class="icon-btn" onclick={() => (editingEntry = j.id)} aria-label={t('Edit entry')}><Icon name="edit" size={14} /></button>
								<form method="POST" action="?/unjournal" use:enhance={({ cancel }) => { if (!confirm(t('Remove this entry?'))) cancel(); }}><input type="hidden" name="id" value={j.id} /><button class="icon-btn" aria-label={t('Remove entry')}><Icon name="x" size={14} /></button></form>
							{/if}
						{/if}
					</div>
				{:else}
					<p class="muted small">{t('Nothing yet. Log when you cook it, and what you’d change.')}</p>
				{/each}
			</section>
		</div>
	</div>
	{#if toast}<div class="toast" class:error={toastError} role={toastError ? 'alert' : 'status'}>{toast}</div>{/if}
</article>

<style>
	.recipe { padding-top: 12px; }
	.bar { display: flex; justify-content: space-between; align-items: center; position: relative; margin-bottom: 8px; }
	.menu { position: absolute; right: 0; top: 46px; z-index: 30; display: grid; padding: 6px; min-width: 210px; }
	.menu a, .menu button { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 0; background: none; border-radius: 8px; text-decoration: none; cursor: pointer; width: 100%; text-align: left; font-size: 15px; }
	.menu a:hover, .menu button:hover { background: var(--blush); }
	.menu .danger { color: var(--danger); }
	.layout { display: grid; grid-template-columns: minmax(280px, 400px) 1fr; gap: clamp(24px, 5vw, 64px); align-items: start; }
	.banner { display: block; width: 100%; aspect-ratio: 21 / 9; max-height: 420px; object-fit: cover; border-radius: 18px; margin-bottom: 22px; box-shadow: var(--shadow); }
	.layout.landscape { grid-template-columns: 1fr; gap: 18px; }
	.layout.landscape .visual { position: static; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
	.layout.landscape .visual .pop { flex-basis: 100%; }
	.day { width: auto; min-height: 34px; padding: 4px 8px; }
	.entry-edit { flex: 1; gap: 8px; }
	.visual { position: sticky; top: 24px; display: grid; gap: 22px; justify-items: center; }
	.plate-big { width: min(100%, 360px); animation: settle 1.1s var(--ease); }
	@keyframes settle { from { transform: rotate(-25deg) scale(0.92); opacity: 0; } }
	.chips { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
	.chip.cook { background: var(--text); color: var(--surface); border-color: var(--text); padding: 0 26px; font-family: var(--serif); }
	.actions { display: flex; gap: 8px; }
	.pop { padding: 16px; width: min(320px, 100%); }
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
	.leader.done .what, .leader.done .amt { text-decoration: line-through; color: var(--ink-4); }
	.steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 22px; }
	.step { display: grid; grid-template-columns: 44px 1fr; gap: 12px; }
	.step p { font-family: var(--serif); font-size: 17px; line-height: 1.6; }
	.num { font-size: 38px; line-height: 1; color: var(--ink-3); }
	.uses { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
	.uses li { font-size: 13px; padding: 3px 10px; border-radius: 999px; background: var(--blush-2, var(--blush)); color: var(--ink-2); }
	.timer { height: 30px; font-size: 13px; justify-self: start; }
	.note { padding: 14px 16px; border: 1px solid color-mix(in srgb, var(--ember) 35%, transparent); background: color-mix(in srgb, var(--ember) 6%, var(--surface)); border-radius: 12px; }
	.note p { white-space: pre-wrap; }
	.journal { border-top: 1px solid var(--line); padding-top: 24px; }
	.entry { display: flex; gap: 12px; align-items: flex-start; }
	.dot { width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--ink-3); margin-top: 6px; flex: none; }
	.dot.made { background: var(--ember); border-color: var(--ember); }
	.units { width: auto; min-height: 36px; padding: 4px 10px; font-size: 14px; }
	.ref { font-family: var(--sans); font-size: 12px; color: var(--ember); text-decoration: none; margin-left: 4px; }
	.settings { min-width: 300px; padding: 16px; gap: 10px; }
	.assets .leader a { text-decoration: none; }
	.extras .amt { white-space: normal; overflow-wrap: anywhere; text-align: right; max-width: 65%; }
	.attach .input { flex: 1; min-width: 160px; }
	@media (max-width: 640px) { .attach .input[type='file'] { flex-basis: 100%; } }
	.made-form { padding: 14px; }
	.subs { display: block; font-family: var(--sans); font-size: 13px; color: var(--muted); }
	.have { color: var(--ember); display: inline-grid; place-items: center; transform: translateY(2px); }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
	.use { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; gap: 6px; margin: 0; }
	.use legend { padding: 0 6px; color: var(--muted); }
	.userow { display: flex; align-items: center; gap: 8px; }
	.userow .grow { flex: 1; }
	.userow .qty { width: 80px; min-height: 32px; padding: 4px 8px; }
	.userow .unit { min-width: 28px; }
	.jphoto { width: 160px; height: 120px; object-fit: cover; border-radius: 10px; margin-top: 6px; }
	.toast { position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); background: var(--text); color: var(--surface); padding: 12px 18px; border-radius: 12px; box-shadow: var(--shadow); z-index: 40; animation: up 0.3s var(--ease); }
	.toast.error { background: var(--danger); color: #fff; }
	@keyframes up { from { transform: translate(-50%, 10px); opacity: 0; } }
	@media (max-width: 900px) {
		.layout { grid-template-columns: 1fr; }
		.visual { position: static; }
		.plate-big { width: min(74vw, 320px); }
	}
	@media print {
		.bar, .actions, .chips, .journal, .pop { display: none !important; }
		.layout { grid-template-columns: 200px 1fr; }
	}
</style>
