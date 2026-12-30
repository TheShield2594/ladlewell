<script lang="ts">
	import { untrack } from 'svelte';
	import { localDay, localToday } from '$lib/today.svelte';
	import { photoSources } from '$lib/photo';
	import { enhance } from '$lib/enhance.svelte';
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { t, tn, locale } from '$lib/i18n';

	let { data } = $props();
	let editing = $state<string | null>(null);
	const filtered = $derived(Object.values(data.filters).some(Boolean));

	const clock = localToday(untrack(() => data.today));
	/** Entries grouped under month headings, newest first, as they come from the server. */
	const months = $derived.by(() => {
		const out: { label: string; items: typeof data.items }[] = [];
		for (const e of data.items) {
			const label = new Date(e.at + 'Z').toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
			if (out[out.length - 1]?.label !== label) out.push({ label, items: [] });
			out[out.length - 1].items.push(e);
		}
		return out;
	});
	const heading = (e: (typeof data.items)[number]) =>
		e.kind === 'made' ? (e.who ? t('{name} made it', { name: e.who }) : t('Made it')) : e.kind === 'comment' ? (e.who ?? (e.importedBy ? t('{name}, imported by {who}', { name: e.subject || t('Note'), who: e.importedBy }) : e.subject)) : e.subject || t('Note');
	const pageHref = (n: number) => {
		const u = new URL(page.url);
		u.searchParams.set('page', String(n));
		return u.pathname + u.search;
	};
</script>

<svelte:head><title>{t('Timeline')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:22px;max-width:860px">
	<div class="stack" style="gap:6px">
		<h1>{t('Timeline')}</h1>
		<p class="muted">{t('Everything your household cooked and noted, newest first.')}</p>
	</div>

	<form class="filters card" method="GET">
		<input class="input q" name="q" value={data.filters.q} placeholder={t('Recipe or words…')} aria-label={t('Search the timeline')} />
		<select class="select" name="kind" aria-label={t('Kind')}>
			<option value="">{t('Everything')}</option>
			<option value="made" selected={data.filters.kind === 'made'}>{t('Made it')}</option>
			<option value="comment" selected={data.filters.kind === 'comment'}>{t('Notes and comments')}</option>
		</select>
		{#if data.people.length > 1}
			<select class="select" name="person" aria-label={t('Person')}>
				<option value="">{t('Everyone')}</option>
				{#each data.people as p (p.id)}<option value={p.id} selected={data.filters.person === p.id}>{p.name}</option>{/each}
			</select>
		{/if}
		<label class="row small">{t('From')} <input class="input d" type="date" name="from" value={data.filters.from} max={clock.value} /></label>
		<label class="row small">{t('To')} <input class="input d" type="date" name="to" value={data.filters.to} max={clock.value} /></label>
		<button class="btn sm solid">{t('Filter')}</button>
		{#if filtered}<a class="btn sm ghost" href="/timeline">{t('Clear')}</a>{/if}
	</form>

	{#if data.total}<p class="small muted">{tn('{n} entry', '{n} entries', data.total)}</p>{/if}

	{#each months as m (m.label)}
		<section class="stack" style="gap:4px">
			<h2 class="eyebrow">{m.label}</h2>
			<ol class="line">
				{#each m.items as e (e.id)}
					<li class="entry">
						<span class="dot" class:made={e.kind === 'made'}></span>
						<a class="thumb" href="/r/{e.recipe.slug}" tabindex="-1" aria-hidden="true"><Plate src={e.recipe.image} small /></a>
						<div class="stack body">
							<div class="spread top">
								<span><a class="serif rname" href="/r/{e.recipe.slug}">{e.recipe.name}</a></span>
								<time class="small muted" datetime={e.at.replace(' ', 'T') + 'Z'}>{new Date(e.at + 'Z').toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })}</time>
							</div>
							{#if editing === e.id}
								<form method="POST" action="?/edit" use:enhance={() => async ({ update, result }) => { await update(); if (result.type === 'success') editing = null; }} class="stack" style="gap:8px">
									<input type="hidden" name="id" value={e.id} /><input type="hidden" name="dayWas" value={localDay(e.at)} />
									<textarea class="textarea" name="body" rows="2" aria-label={t('Entry text')}>{e.body}</textarea>
									<div class="row">
										<label class="row small">{e.kind === 'made' ? t('Made on') : t('Date')} <input class="input d" type="date" name="day" value={localDay(e.at)} max={clock.value} /></label>
										<button class="btn sm solid">{t('Save')}</button>
										<button type="button" class="btn sm ghost" onclick={() => (editing = null)}>{t('Cancel')}</button>
									</div>
								</form>
							{:else}
								<span class="small muted">{#if e.who}<Avatar name={e.who} image={e.avatar} size={20} />{' '}{/if}{heading(e)}</span>
								{#if e.body}<p>{e.body}</p>{/if}
								{#if e.image}<a href="/images/{e.image}" target="_blank"><img class="photo" {...photoSources(e.image)} sizes="160px" alt={t('How it turned out')} loading="lazy" /></a>{/if}
							{/if}
						</div>
						{#if e.canChange && editing !== e.id}
							<div class="tools">
								<button class="icon-btn" onclick={() => (editing = e.id)} aria-label={t('Edit entry')}><Icon name="edit" size={15} /></button>
								<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm(t('Remove this entry?'))) cancel(); }}>
									<input type="hidden" name="id" value={e.id} /><button class="icon-btn" aria-label={t('Remove entry')}><Icon name="x" size={15} /></button>
								</form>
							</div>
						{/if}
					</li>
				{/each}
			</ol>
		</section>
	{:else}
		<p class="muted empty">{filtered ? t('Nothing matches those filters.') : t('Nothing yet. Press “I made this” on a recipe after you cook it.')}</p>
	{/each}

	{#if data.pages > 1}
		<nav class="row pager" aria-label={t('Pages')}>
			{#if data.page > 1}<a class="btn sm" href={pageHref(data.page - 1)}>{t('Newer')}</a>{/if}
			<span class="small muted">{t('Page {n} of {total}', { n: data.page, total: data.pages })}</span>
			{#if data.page < data.pages}<a class="btn sm" href={pageHref(data.page + 1)}>{t('Older')}</a>{/if}
		</nav>
	{/if}
</div>

<style>
	.filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 12px; }
	.filters .input, .filters .select { width: auto; min-height: 36px; padding: 4px 10px; }
	.filters .q { flex: 1 1 180px; }
	.d { width: auto; min-height: 34px; padding: 4px 8px; }
	.line { list-style: none; margin: 0; padding: 0 0 0 6px; border-left: 1px solid var(--line); }
	.entry { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0 12px 14px; position: relative; }
	.entry + .entry { border-top: 1px dotted var(--line-strong); }
	.dot { position: absolute; left: -11px; top: 20px; width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--ink-3); background: var(--bg, var(--surface)); }
	.dot.made { background: var(--ember); border-color: var(--ember); }
	.thumb { width: 52px; flex: none; }
	.body { flex: 1; gap: 4px; min-width: 0; }
	.top { gap: 10px; align-items: baseline; }
	.rname { font-size: 17px; text-decoration: none; }
	.body p { white-space: pre-wrap; }
	.photo { width: 160px; height: 120px; object-fit: cover; border-radius: 10px; margin-top: 4px; }
	.tools { display: flex; gap: 2px; flex: none; }
	.empty { text-align: center; padding: 30px; }
	.pager { justify-content: center; gap: 14px; }
	@media (max-width: 640px) {
		.filters { display: grid; grid-template-columns: 1fr 1fr; padding: 14px; border-radius: 20px; }
		.filters .q, .filters > .select { grid-column: 1 / -1; width: 100%; }
		.filters .input, .filters .select { width: 100%; min-width: 0; min-height: 44px; }
		.filters label { display: grid; gap: 4px; min-width: 0; }
		.filters .btn { min-height: 44px; }
		.filters .btn:nth-last-child(1):is(button) { grid-column: 1 / -1; }
		.entry { gap: 12px; padding-right: 0; flex-wrap: wrap; }
		.body { flex-basis: 0; }
		.top { flex-direction: column; gap: 0; }
		.tools { flex-direction: column; margin: -6px -8px 0 0; }
	}
</style>
