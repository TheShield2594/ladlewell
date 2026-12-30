<script lang="ts">
	import { untrack } from 'svelte';
	import { photoSources } from '$lib/photo';
	import { enhance } from '$lib/enhance.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { t, locale } from '$lib/i18n';
	import { formatQuantity } from '$lib/format';
	import { dayOffset, localDay, localToday } from '$lib/today.svelte';
	import type { RecipeJournalEntry } from '$lib/server/journal';
	import type { PantryUse } from '$lib/server/pantry';

	let {
		open = $bindable(false),
		editing = $bindable(null),
		scale,
		servings,
		today,
		pantry,
		journal,
		disableComments
	}: {
		open: boolean;
		editing: string | null;
		scale: number;
		servings: number;
		today: string;
		pantry: PantryUse[];
		journal: RecipeJournalEntry[];
		disableComments: boolean | undefined;
	} = $props();

	const clock = localToday(untrack(() => today));
	/** The day picked in "I made this"; the hidden offset goes with it, so the entry lands on that day here. */
	// Not a $derived, which the server would fill in with its own day.
	// eslint-disable-next-line svelte/prefer-writable-derived
	let madeDay = $state('');
	$effect(() => { madeDay = open ? clock.value : ''; });
	const pantryAmount = (q: number | null, unit: string | null) => (q == null ? '' : [formatQuantity(q), unit].filter(Boolean).join(' '));
	/** Four significant figures: 2 g of a kilo bag is 0.002, not 0. */
	const typed = (q: number | null) => (q == null ? '' : String(Number(q.toPrecision(4))));
</script>

<section class="stack journal" style="gap:12px">
	<div class="spread">
		<h2>{t('Kitchen journal')}</h2>
		<button class="btn sm solid" onclick={() => (open = !open)} aria-expanded={open}><Icon name="check" size={16} /> {t('I made this')}</button>
	</div>
	{#if open}
		<form method="POST" action="?/made" enctype="multipart/form-data" use:enhance class="card made-form stack">
			<textarea class="textarea" name="body" rows="2" aria-label={t('Journal note')} placeholder={t('How did it go? (optional)')}></textarea>
			<label class="row small">{t('Made on')} <input class="input day" type="date" name="day" bind:value={madeDay} max={clock.value} /></label>
			<input type="hidden" name="tz" value={dayOffset(madeDay)} />
			<label class="row small"><Icon name="image" size={16} /> {t('Photo')} <input type="file" name="photo" accept="image/*" /></label>
			{#if pantry.length}
				<fieldset class="use stack">
					<legend class="small">{t('Use from the pantry')}{#if scale !== 1} · {t('for {n}', { n: formatQuantity(servings) })}{/if}</legend>
					{#each pantry as p (p.index)}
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
	{#if !disableComments}
		<form method="POST" action="?/comment" use:enhance class="row" style="flex-wrap:nowrap">
			<input class="input" name="body" placeholder={t('Add a note or tweak for next time…')} aria-label={t('Journal note')} />
			<button class="btn sm">{t('Add')}</button>
		</form>
	{/if}
	{#each journal as j (j.id)}
		<div class="entry">
			<span class="dot" class:made={j.kind === 'made'}></span>
			{#if editing === j.id}
				<form method="POST" action="?/editJournal" use:enhance class="stack entry-edit">
					<input type="hidden" name="id" value={j.id} /><input type="hidden" name="dayWas" value={localDay(j.at)} />
					<textarea class="textarea" name="body" rows="2" aria-label={t('Entry text')}>{j.body}</textarea>
					<div class="row">
						<label class="row small">{j.kind === 'made' ? t('Made on') : t('Date')} <input class="input day" type="date" name="day" value={localDay(j.at)} max={clock.value} /></label>
						<button class="btn sm solid">{t('Save')}</button>
						<button type="button" class="btn sm ghost" onclick={() => (editing = null)}>{t('Cancel')}</button>
					</div>
				</form>
			{:else}
				<div class="stack" style="gap:2px;flex:1">
					<span class="small muted">{#if j.who}<Avatar name={j.who} image={j.avatar} size={20} />{' '}{/if}{j.kind === 'made' ? (j.who ? t('{name} made it', { name: j.who }) : t('Made it')) : j.who || (j.importedBy ? t('{name}, imported by {who}', { name: j.subject || t('Note'), who: j.importedBy }) : j.subject)} · {new Date(j.at + 'Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
					{#if j.body}<p>{j.body}</p>{:else if j.subject && j.kind !== 'made'}<p>{j.subject}</p>{/if}
					{#if j.image}<a href="/images/{j.image}" target="_blank"><img class="jphoto" {...photoSources(j.image)} sizes="160px" alt={t('How it turned out')} loading="lazy" /></a>{/if}
				</div>
				{#if j.canChange}
					<button class="icon-btn" onclick={() => (editing = j.id)} aria-label={t('Edit entry')}><Icon name="edit" size={14} /></button>
					<form method="POST" action="?/unjournal" use:enhance={({ cancel }) => { if (!confirm(t('Remove this entry?'))) cancel(); }}><input type="hidden" name="id" value={j.id} /><button class="icon-btn" aria-label={t('Remove entry')}><Icon name="x" size={14} /></button></form>
				{/if}
			{/if}
		</div>
	{:else}
		<p class="muted small">{t('Nothing yet. Log when you cook it, and what you’d change.')}</p>
	{/each}
</section>

<style>
	.journal { border-top: 1px solid var(--line); padding-top: 24px; }
	.entry { display: flex; gap: 12px; align-items: flex-start; }
	.dot { width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--ink-3); margin-top: 6px; flex: none; }
	.dot.made { background: var(--ember); border-color: var(--ember); }
	.entry-edit { flex: 1; gap: 8px; }
	.day { width: auto; min-height: 34px; padding: 4px 8px; }
	.made-form { padding: 14px; }
	.use { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; gap: 6px; margin: 0; }
	.use legend { padding: 0 6px; color: var(--muted); }
	.userow { display: flex; align-items: center; gap: 8px; }
	.userow .grow { flex: 1; }
	.userow .qty { width: 80px; min-height: 32px; padding: 4px 8px; }
	.userow .unit { min-width: 28px; }
	.jphoto { width: 160px; height: 120px; object-fit: cover; border-radius: 10px; margin-top: 6px; }
	@media print { .journal { display: none !important; } }
</style>
