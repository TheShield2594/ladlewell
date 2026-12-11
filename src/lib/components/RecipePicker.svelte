<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import Plate from './Plate.svelte';
	import type { RecipeSummary } from '$lib/types';
	import { t } from '$lib/i18n';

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
	onMount(() => input.focus());
</script>

<div class="veil" onclick={onclose} role="presentation"></div>
<div class="dlg card" role="dialog" aria-modal="true" aria-label={title}>
	<div class="spread"><h2>{title}</h2><button class="icon-btn" onclick={onclose} aria-label={t('Close')}><Icon name="x" /></button></div>
	{@render extra?.()}
	<div class="search"><Icon name="search" size={18} /><input bind:this={input} bind:value={q} placeholder={t('Find a recipe')} onkeydown={(e) => e.key === 'Escape' && onclose()} /></div>
	<ul>
		{#each items as r (r.id)}
			<li><span class="thumb"><Plate src={r.image} small /></span>{@render pick(r)}</li>
		{/each}
	</ul>
	{@render pick(null)}
</div>

<style>
	.veil { position: fixed; inset: 0; background: rgba(30, 18, 10, 0.32); backdrop-filter: blur(3px); z-index: 50; }
	.dlg { position: fixed; z-index: 51; left: 50%; top: 8vh; transform: translateX(-50%); width: min(560px, 94vw); max-height: 84vh; display: grid; grid-template-rows: auto auto auto 1fr auto; gap: 14px; padding: 22px; }
	.search { display: flex; align-items: center; gap: 10px; padding: 0 14px; height: 46px; border: 1px solid var(--line); border-radius: 12px; }
	.search input { flex: 1; border: 0; background: none; outline: none; font-size: 16px; }
	ul { list-style: none; margin: 0; padding: 0; overflow: auto; min-height: 120px; }
	li { display: flex; align-items: center; gap: 10px; }
	li :global(form) { flex: 1; }
	.thumb { width: 36px; flex: none; }
</style>
