<script lang="ts">
	import Logo from './Logo.svelte';
	let { src, alt = '', small = false }: { src: string | null | undefined; alt?: string; small?: boolean } = $props();
	let broken = $state(false);
</script>

<div class="plate" class:empty={!src || broken} class:small>
	{#if src && !broken}
		<img src={src.startsWith('http') || src.startsWith('/') || src.startsWith('blob:') ? src : `/images/${src}`} {alt} loading="lazy" onerror={() => (broken = true)} />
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
