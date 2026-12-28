<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import Plate from './Plate.svelte';
	import type { RecipeSummary } from '$lib/types';
	import { t } from '$lib/i18n';
	import { overlay } from '$lib/overlay';

	let { title, onclose, pick, extra }: { title: string; onclose: () => void; pick: Snippet<[RecipeSummary | null]>; extra?: Snippet } = $props();
	let q = $state('');
	let items = $state<RecipeSummary[]>([]);
	let input: HTMLInputElement;
	let timer: ReturnType<typeof setTimeout>;
	$effect(() => {
		void q;
		clearTimeout(timer);
		timer = setTimeout(async () => {
			const res = await fetch(`/api/recipes?q=${encodeURIComponent(q)}&limit=20&sort=${q ? 'name' : 'random'}`);
			if (res.ok) items = (await res.json()).items;
		}, 150);
	});
	// Not on touch screens, where the keyboard would cover the recipes on offer.
	onMount(() => { if (matchMedia('(pointer: fine)').matches) input.focus(); });
</script>

<div class="veil" onclick={onclose} role="presentation"></div>
<div class="dlg card" role="dialog" aria-modal="true" aria-label={title} use:overlay={{ onclose }}>
	<div class="spread"><h2>{title}</h2><button class="icon-btn" onclick={onclose} aria-label={t('Close')}><Icon name="x" /></button></div>
	{@render extra?.()}
	<div class="search boxed"><Icon name="search" size={18} /><input bind:this={input} bind:value={q} placeholder={t('Find a recipe')} aria-label={t('Find a recipe')} type="search" enterkeyhint="search" autocapitalize="none" autocomplete="off" /></div>
	<ul>
		{#each items as r (r.id)}
			<li><span class="thumb"><Plate src={r.image} small /></span>{@render pick(r)}</li>
		{/each}
	</ul>
	{@render pick(null)}
</div>

<style>
	.veil { position: fixed; inset: 0; background: rgba(30, 18, 10, 0.32); backdrop-filter: blur(3px); z-index: 50; }
	.dlg { position: fixed; z-index: 51; left: 50%; top: 8vh; transform: translateX(-50%); width: min(560px, 94vw); max-height: 84vh; display: flex; flex-direction: column; overflow: auto; gap: 14px; padding: 22px; }
	/* Only the recipes give way when it's tight, whatever the page puts above them. */
	.dlg > :global(*) { flex: none; }
	.dlg > ul { flex: 1 1 auto; }
	.search { display: flex; align-items: center; gap: 10px; padding: 0 14px; height: 46px; border: 1px solid var(--field); border-radius: 12px; }
	.search input::-webkit-search-cancel-button { appearance: none; }
	.search input { flex: 1; min-width: 0; align-self: stretch; border: 0; background: none; font-size: 16px; }
	ul { list-style: none; margin: 0; padding: 0; overflow: auto; min-height: 120px; }
	li { display: flex; align-items: center; gap: 10px; }
	li :global(form) { flex: 1; }
	.thumb { width: 36px; flex: none; }
	@media (max-width: 900px) {
		.dlg { inset: calc(var(--safe-t) + 8px) 0 0; top: calc(var(--safe-t) + 8px); left: 0; transform: none; width: 100%; max-width: 640px; margin-inline: auto; max-height: none; padding: 12px 18px calc(var(--safe-b) + 12px); border-radius: var(--r-lg) var(--r-lg) 0 0; animation: sheet-in 0.32s var(--ease); }
		.dlg :global(.chip) { height: 36px; }
		.dlg > ul { overscroll-behavior: contain; flex-basis: 0; }
		li { min-height: 52px; }
		li :global(.pick-btn) { min-height: 52px; font-size: 17px; }
		.thumb { width: 42px; }
	}
</style>
