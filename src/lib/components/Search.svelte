<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { t, locale } from '$lib/i18n';
	import Icon from './Icon.svelte';
	import Plate from './Plate.svelte';
	import { overlay } from '$lib/overlay';
	import type { RecipeSummary } from '$lib/types';
	import { formatMinutes } from '$lib/format';

	let { onclose, onpick }: { onclose: () => void; onpick: (slug: string) => void } = $props();
	let q = $state('');
	let items = $state<RecipeSummary[]>([]);
	let sel = $state(0);
	let input: HTMLInputElement;
	let timer: ReturnType<typeof setTimeout>;

	/** The text the results on screen are for: while someone types, they lag behind it. */
	let shownFor: string | null = null;
	let latest = 0;
	let gone = false;

	async function load() {
		clearTimeout(timer);
		const asked = q;
		const mine = ++latest;
		try {
			const res = await fetch(`/api/recipes?q=${encodeURIComponent(asked)}&limit=12&sort=${asked ? 'name' : 'recent'}`);
			const found = res.ok ? (await res.json()).items : null;
			// An answer that comes in after a newer question's is out of date.
			if (!found || mine !== latest) return;
			items = found;
			sel = 0;
			shownFor = asked;
		} catch {
			/* no connection: what's there stays */
		}
	}
	/** Enter opens what matches the text as it is now, waiting for it if need be. */
	async function openPicked() {
		const asked = q;
		if (shownFor !== asked) await load();
		if (!gone && q === asked && shownFor === asked && items[sel]) onpick(items[sel].slug);
	}
	$effect(() => {
		void q;
		clearTimeout(timer);
		timer = setTimeout(load, 120);
	});
	onMount(() => input.focus());
	onDestroy(() => { gone = true; clearTimeout(timer); });

	function key(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); e.preventDefault(); }
		else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); e.preventDefault(); }
		else if (e.key === 'Enter') void openPicked();
	}
</script>

<div class="veil" onclick={onclose} role="presentation"></div>
<div class="pal card" role="dialog" aria-modal="true" aria-label={t('Search recipes')} use:overlay={{ onclose }}>
	<div class="bar">
		<Icon name="search" />
		<input type="search" enterkeyhint="search" autocapitalize="none" autocomplete="off" bind:this={input} bind:value={q} onkeydown={key} placeholder={t('Search recipes, ingredients, tags…')} aria-label={t('Search')} />
		<kbd>esc</kbd>
		<button class="icon-btn close" onclick={onclose} aria-label={t('Close')}><Icon name="x" size={22} /></button>
	</div>
	<!-- Says which recipe Enter opens, as the arrow keys move and as results come in. -->
	<p class="visually-hidden" role="status">{items[sel]?.name ?? (q ? t('Nothing matches that yet.') : '')}</p>
	<ul>
		{#each items as r, i (r.id)}
			<li>
				<button class="hit-row" class:sel={i === sel} onmouseenter={() => (sel = i)} onclick={() => onpick(r.slug)}>
					<span class="thumb"><Plate src={r.image} small /></span>
					<span class="nm serif">{r.name}</span>
					{#if r.totalMinutes}<span class="muted small">{formatMinutes(r.totalMinutes, locale())}</span>{/if}
				</button>
			</li>
		{:else}
			<li class="empty muted">{q ? t('Nothing matches that yet.') : t('Start typing…')}</li>
		{/each}
	</ul>
</div>

<style>
	.veil { position: fixed; inset: 0; background: rgba(30, 18, 10, 0.32); backdrop-filter: blur(3px); z-index: 50; }
	.pal { position: fixed; z-index: 51; top: 12vh; left: 50%; transform: translateX(-50%); width: min(620px, 94vw); overflow: hidden; }
	.bar { display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--line); }
	/* The caret is in the only field there is; the line under it says so too. */
	.bar:has(input:focus) { box-shadow: inset 0 -2px 0 var(--focus); }
	.bar input { flex: 1; min-width: 0; border: 0; background: transparent; font-size: 18px !important; font-family: var(--serif); outline: 2px solid transparent; }
	kbd { font: 11px var(--sans); border: 1px solid var(--line); border-radius: 5px; padding: 1px 6px; color: var(--muted); }
	ul { list-style: none; margin: 0; padding: 6px; max-height: 56vh; overflow: auto; }
	.hit-row { width: 100%; display: flex; align-items: center; gap: 12px; padding: 8px 10px; border: 0; background: none; border-radius: 10px; cursor: pointer; text-align: left; }
	.hit-row.sel { background: var(--blush); box-shadow: inset 0 0 0 1.5px var(--field); }
	.thumb { width: 38px; flex: none; }
	.bar input::-webkit-search-cancel-button { appearance: none; }
	.close { display: none; }
	.nm { flex: 1; font-size: 16px; }
	.empty { padding: 18px; text-align: center; }
	/* On a phone, search is a screen of its own, so the keyboard never covers a floating box. */
	@media (max-width: 900px) {
		.veil { display: none; }
		.pal { inset: 0; top: 0; left: 0; width: 100%; transform: none; border-radius: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); }
		.bar { padding: calc(var(--safe-t) + 4px) 6px 4px var(--gutter); min-height: calc(var(--safe-t) + 56px); }
		.bar input { align-self: stretch; }
		kbd { display: none; }
		.close { display: grid; width: 44px; height: 44px; flex: none; }
		ul { max-height: none; padding: 8px 10px calc(var(--safe-b) + 40vh); overscroll-behavior: contain; }
		.hit-row { min-height: 60px; gap: 14px; }
		.hit-row.sel { background: none; box-shadow: none; }
		.hit-row:active { background: color-mix(in srgb, var(--text) 6%, transparent); }
		.thumb { width: 44px; }
		.nm { font-size: 17px; }
	}
</style>
