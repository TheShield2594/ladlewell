<script lang="ts">
	import { page } from '$app/state';
	/** builtin: always draw the ladle (photo placeholders), even when a custom logo is set. */
	let { size = 32, word = true, builtin = false }: { size?: number; word?: boolean; builtin?: boolean } = $props();
	const custom = $derived(builtin ? null : (page.data as { icons?: { logo: string | null } }).icons?.logo ?? null);
	const tile = $derived((page.data as { icons?: { background?: string } }).icons?.background ?? '#F5E2D4');
	const name = $derived((page.data as { siteName?: string }).siteName || 'Ladlewell');
	/** The hanging ladle doubles as the L, so a name starting with L drops its own. */
	const asL = $derived(word && !custom && /^l/i.test(name));
</script>

<span class="logo" class:as-l={asL} style="--s:{size}px" role={word ? 'img' : undefined} aria-label={word ? name : undefined}>
	{#if custom}
	<img src={custom} alt="" width={size} height={size} class="custom" style="--tile:{tile}" />
	{:else}
	<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
		<g transform="translate(4 3)">
			<path d="M13 40.5 L14.7 12 Q15.6 9.8 16.5 12 L18.4 40.5 Z" fill="currentColor" />
			<path d="M15.6 12.4 C15.4 3.6 27 3.4 27 10.2 C27 12.8 25 13.8 23.4 13.1" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
			<path d="M13 40 A15.5 15.5 0 0 0 44 40 Z" fill="currentColor" />
			<ellipse cx="28.5" cy="40" rx="15.5" ry="4.2" fill="var(--ember)" stroke="currentColor" stroke-width="2" />
		</g>
	</svg>
	{/if}
	{#if word}<span class="word" aria-hidden="true">{asL ? name.slice(1) : name}</span>{/if}
</span>

<style>
	.logo { display: inline-flex; align-items: flex-end; gap: calc(var(--s) * 0.18); line-height: 1; }
	.custom { object-fit: contain; border-radius: calc(var(--s) * 0.18); }
	/* Uploaded logos are often dark artwork on transparency, which vanishes on the dark theme:
	   sit them on the site's home-screen background colour, the backdrop they were chosen against. */
	:global(:root[data-theme='dark']) .custom { background: var(--tile); padding: calc(var(--s) * 0.1); }
	.word { font-family: var(--serif); font-size: calc(var(--s) * 0.78); letter-spacing: 0.01em; padding-bottom: calc(var(--s) * 0.04); }
	/* The ladle stands in for the L: the rest of the word sits on the bowl's rim line. */
	.as-l { gap: 0; }
	.as-l .word { font-size: calc(var(--s) * 0.74); margin-left: calc(var(--s) * -0.22); padding-bottom: calc(var(--s) * 0.09); letter-spacing: 0; }
</style>
