<script module lang="ts">
	/** Per logo URL: is it dark artwork on transparency, which would vanish on the dark theme? */
	const darkArt = new Map<string, boolean>();

	/** Shrink the image onto a canvas and look at its visible pixels. */
	function measure(img: HTMLImageElement): boolean {
		const n = 32;
		const g = Object.assign(document.createElement('canvas'), { width: n, height: n }).getContext('2d', { willReadFrequently: true });
		if (!g) return false;
		g.drawImage(img, 0, 0, n, n);
		const px = g.getImageData(0, 0, n, n).data;
		let clear = 0, weight = 0, lum = 0;
		for (let i = 0; i < px.length; i += 4) {
			const a = px[i + 3] / 255;
			if (a < 0.5) clear++;
			weight += a;
			lum += a * (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
		}
		// An opaque logo brings its own background; only see-through artwork that is mostly dark needs a backdrop.
		return clear / (n * n) > 0.1 && weight > 0 && lum / weight < 0.45;
	}

	const isLight = (hex: string) => {
		const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
		return !m || 0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16) > 140;
	};
</script>

<script lang="ts">
	import { page } from '$app/state';
	/** builtin: always draw the ladle (photo placeholders), even when a custom logo is set. */
	let { size = 32, word = true, builtin = false }: { size?: number; word?: boolean; builtin?: boolean } = $props();
	const custom = $derived(builtin ? null : (page.data as { icons?: { logo: string | null } }).icons?.logo ?? null);
	/** Backdrop for dark artwork: the home-screen icon colour, unless that is dark too. */
	const tile = $derived.by(() => {
		const bg = (page.data as { icons?: { background?: string } }).icons?.background ?? '#F5E2D4';
		return isLight(bg) ? bg : '#F5E2D4';
	});
	let img = $state<HTMLImageElement>();
	let needsTile = $state(false);
	$effect(() => {
		const el = img, src = custom;
		if (!el || !src) return;
		const check = () => {
			if (!darkArt.has(src)) {
				try { darkArt.set(src, measure(el)); } catch { darkArt.set(src, false); }
			}
			needsTile = darkArt.get(src)!;
		};
		needsTile = darkArt.get(src) ?? false;
		if (el.complete && el.naturalWidth) check();
		else el.addEventListener('load', check, { once: true });
		return () => el.removeEventListener('load', check);
	});
	const name = $derived((page.data as { siteName?: string }).siteName || 'Ladlewell');
	/** The hanging ladle doubles as the L, so a name starting with L drops its own. */
	const asL = $derived(word && !custom && /^l/i.test(name));
</script>

<span class="logo" class:as-l={asL} style="--s:{size}px" role={word ? 'img' : undefined} aria-label={word ? name : undefined}>
	{#if custom}
	<img src={custom} alt="" width={size} height={size} class="custom" class:tile={needsTile} style="--tile:{tile}" bind:this={img} />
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
	/* Dark artwork on transparency vanishes on the dark theme: sit it on the site's home-screen
	   background colour, the backdrop it was chosen against. Light or opaque logos are left alone. */
	:global(:root[data-theme='dark']) .custom.tile { background: var(--tile); padding: calc(var(--s) * 0.1); }
	.word { font-family: var(--serif); font-size: calc(var(--s) * 0.78); letter-spacing: 0.01em; padding-bottom: calc(var(--s) * 0.04); }
	/* The ladle stands in for the L: the rest of the word sits on the bowl's rim line. */
	.as-l { gap: 0; }
	.as-l .word { font-size: calc(var(--s) * 0.74); margin-left: calc(var(--s) * -0.22); padding-bottom: calc(var(--s) * 0.09); letter-spacing: 0; }
</style>
