<script lang="ts">
	import type { RecipeSummary } from '$lib/types';
	import { formatMinutes } from '$lib/format';
	import Icon from './Icon.svelte';
	import Plate from './Plate.svelte';
	import { t, locale } from '$lib/i18n';
	let { r, href = `/r/${r.slug}` }: { r: RecipeSummary; href?: string } = $props();
</script>

<a class="rc" {href}>
	<div class="plate-wrap"><Plate src={r.image} alt="" /></div>
	<div class="meta">
		<h3>{r.name}</h3>
		<div class="row small muted" style="gap:12px">
			{#if r.totalMinutes}<span class="row" style="gap:5px"><Icon name="clock" size={14} />{formatMinutes(r.totalMinutes, locale())}</span>{/if}
			{#if r.rating}<span class="row" style="gap:4px"><Icon name="star" size={13} fill />{r.rating}</span>{/if}
			{#if r.favorite}<span class="row" style="gap:4px" aria-label={t('Favorite')}><Icon name="heart" size={13} fill /></span>{/if}
		</div>
	</div>
</a>

<style>
	.rc {
		display: grid; gap: 14px; padding: 22px 18px 18px; text-decoration: none; border-radius: var(--r-lg);
		background: color-mix(in srgb, var(--surface) 70%, transparent); border: 1px solid var(--line);
		transition: transform 0.25s var(--ease), box-shadow 0.25s var(--ease), background 0.2s;
	}
	/* Only where there's a pointer: on a touch screen hover sticks after a tap. */
	@media (hover: hover) {
		.rc:hover { transform: translateY(-3px); box-shadow: var(--shadow); background: var(--surface); }
		.rc:hover :global(.plate) { transform: rotate(-8deg) scale(1.02); }
	}
	.rc:active { background: var(--surface); transform: scale(0.98); }
	.plate-wrap { width: 72%; margin: 0 auto; }
	.plate-wrap :global(.plate) { transition: transform 0.6s var(--ease); }
	.meta { display: grid; gap: 6px; text-align: center; justify-items: center; }
	/* Words longer than the card (German has them) break rather than run out of it. */
	h3 { max-width: 100%; overflow-wrap: anywhere; hyphens: auto; font-size: 18px; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	@media (max-width: 600px) {
		.rc { gap: 12px; padding: 16px 12px 14px; }
		.plate-wrap { width: 82%; }
		h3 { font-size: 17px; }
	}
</style>
