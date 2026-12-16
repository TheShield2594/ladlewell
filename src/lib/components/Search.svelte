<script lang="ts">
	import { onMount } from 'svelte';
	import { t, locale } from '$lib/i18n';
	import Icon from './Icon.svelte';
	import type { RecipeSummary } from '$lib/types';
	import { formatMinutes } from '$lib/format';

	let { onclose, onpick }: { onclose: () => void; onpick: (slug: string) => void } = $props();
	let q = $state('');
	let items = $state<RecipeSummary[]>([]);
	let sel = $state(0);
	let input: HTMLInputElement;
	let timer: ReturnType<typeof setTimeout>;

	async function load() {
		const res = await fetch(`/api/recipes?q=${encodeURIComponent(q)}&limit=12&sort=${q ? 'name' : 'recent'}`);
		if (res.ok) { items = (await res.json()).items; sel = 0; }
	}
	$effect(() => {
		void q;
		clearTimeout(timer);
		timer = setTimeout(load, 120);
	});
	onMount(() => input.focus());

	function key(e: KeyboardEvent) {
		if (e.key === 'Escape') onclose();
		else if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); e.preventDefault(); }
		else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); e.preventDefault(); }
		else if (e.key === 'Enter' && items[sel]) onpick(items[sel].slug);
	}
</script>

<div class="veil" onclick={onclose} role="presentation"></div>
<div class="pal card" role="dialog" aria-modal="true" aria-label={t('Search recipes')}>
	<div class="bar">
		<Icon name="search" />
		<input bind:this={input} bind:value={q} onkeydown={key} placeholder={t('Search recipes, ingredients, tags…')} aria-label={t('Search')} />
		<kbd>esc</kbd>
	</div>
	<ul>
		{#each items as r, i (r.id)}
			<li>
				<button class:sel={i === sel} onmouseenter={() => (sel = i)} onclick={() => onpick(r.slug)}>
					<span class="thumb">{#if r.image}<img src="/images/{r.image}" alt="" />{/if}</span>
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
	.bar input { flex: 1; border: 0; background: transparent; font-size: 18px !important; font-family: var(--serif); outline: none; }
	kbd { font: 11px var(--sans); border: 1px solid var(--line); border-radius: 5px; padding: 1px 6px; color: var(--muted); }
	ul { list-style: none; margin: 0; padding: 6px; max-height: 56vh; overflow: auto; }
	button { width: 100%; display: flex; align-items: center; gap: 12px; padding: 8px 10px; border: 0; background: none; border-radius: 10px; cursor: pointer; text-align: left; }
	button.sel { background: var(--blush); }
	.thumb { width: 38px; height: 38px; border-radius: 50%; overflow: hidden; background: var(--blush-2); flex: none; }
	.thumb img { width: 100%; height: 100%; object-fit: cover; }
	.nm { flex: 1; font-size: 16px; }
	.empty { padding: 18px; text-align: center; }
</style>
