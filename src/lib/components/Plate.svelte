<script lang="ts">
	import Logo from './Logo.svelte';
	import { photoSources } from '$lib/photo';
	/** `sizes`: how wide the plate is on the page, for the browser to pick a photo that fits (a recipe card's, unless said) */
	let { src, alt = '', small = false, sizes = small ? '48px' : '150px' }: { src: string | null | undefined; alt?: string; small?: boolean; sizes?: string } = $props();
	let broken = $state(false);
</script>

<div class="plate" class:empty={!src || broken} class:small>
	{#if src && !broken}
		<img {...photoSources(src)} {sizes} {alt} loading="lazy" onerror={() => (broken = true)} />
	{:else}
		<span class="ph"><Logo size={small ? 20 : 44} word={false} builtin /></span>
	{/if}
</div>

<style>
	.empty { background: radial-gradient(circle at 35% 30%, var(--cream), var(--blush-2) 75%); box-shadow: inset 0 0 0 1px var(--line), 0 10px 24px rgba(60, 35, 20, 0.1); }
	/* Thumbnails: the full plate shadow (18px drop) reads as a smudge at 40px, so scale it down. */
	.plate.small { box-shadow: 0 2px 5px rgba(40, 22, 10, 0.2), 0 1px 2px rgba(40, 22, 10, 0.12); }
	.plate.small.empty { box-shadow: inset 0 0 0 1px var(--line); }
	.ph { display: grid; place-items: center; width: 100%; height: 100%; color: var(--ink-4); }
</style>
