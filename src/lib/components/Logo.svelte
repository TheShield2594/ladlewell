<script lang="ts">
	import { page } from '$app/state';
	/** builtin: always draw the ladle (photo placeholders), even when a custom logo is set. */
	let { size = 32, word = true, builtin = false }: { size?: number; word?: boolean; builtin?: boolean } = $props();
	const custom = $derived(builtin ? null : (page.data as { icons?: { logo: string | null } }).icons?.logo ?? null);
	const name = $derived((page.data as { siteName?: string }).siteName || 'Ladlewell');
</script>

<span class="logo" style="--s:{size}px">
	{#if custom}
	<img src={custom} alt="" width={size} height={size} class="custom" />
	{:else}
	<svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<circle cx="24" cy="44" r="15" stroke-width="2.8" />
		<path d="M9.72 46.5 Q17 42.6 24 45.2 T38.28 46.5 A14.5 14.5 0 0 1 9.72 46.5 Z" fill="currentColor" stroke="none" />
		<path d="M31.1 30.8 L45.4 4.6 C46.6 2.4 50.6 2.2 51.2 4.9 C51.6 6.6 50.4 7.6 49 7.1" stroke-width="2" />
	</svg>
	{/if}
	{#if word}<span class="word">{name}</span>{/if}
</span>

<style>
	.logo { display: inline-flex; align-items: flex-end; gap: calc(var(--s) * 0.18); line-height: 1; }
	.custom { object-fit: contain; border-radius: calc(var(--s) * 0.18); }
	.word { font-family: var(--serif); font-size: calc(var(--s) * 0.78); letter-spacing: 0.01em; padding-bottom: calc(var(--s) * 0.04); }
</style>
