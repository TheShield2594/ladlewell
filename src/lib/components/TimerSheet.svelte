<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import { t } from '$lib/i18n';
	import { overlay } from '$lib/overlay';
	let { onclose, onstart, temp = null }: { onclose: () => void; onstart: (seconds: number) => void; temp?: string | null } = $props();

	const H = Array.from({ length: 13 }, (_, i) => i);
	const M = Array.from({ length: 60 }, (_, i) => i);
	let h = $state(0), m = $state(10), s = $state(0);
	const ITEM = 40;
	let cols: HTMLDivElement[] = [];

	function sync(i: number, el: HTMLDivElement) {
		const v = Math.round(el.scrollTop / ITEM);
		if (i === 0) h = v; else if (i === 1) m = v; else s = v;
	}
	onMount(() => {
		[h, m, s].forEach((v, i) => cols[i]?.scrollTo({ top: v * ITEM }));
	});
	const UNITS = $derived([t('hours'), t('minutes'), t('seconds')]);
	const roll = (i: number, v: number, smooth = false) => cols[i]?.scrollTo({ top: Math.max(0, Math.min(i ? 59 : 12, v)) * ITEM, behavior: smooth ? 'smooth' : 'auto' });
	/** Each wheel is a number field to the keyboard and to a screen reader. */
	function key(e: KeyboardEvent, i: number) {
		const v = [h, m, s][i];
		const to = ({ ArrowUp: v + 1, ArrowRight: v + 1, ArrowDown: v - 1, ArrowLeft: v - 1, PageUp: v + 10, PageDown: v - 10, Home: 0, End: 59 } as Record<string, number>)[e.key];
		if (to === undefined) return;
		e.preventDefault();
		roll(i, to);
	}
	const presets = [1, 3, 5, 10, 15, 30, 45, 60];
	const set = (min: number) => { h = Math.floor(min / 60); m = min % 60; s = 0; [h, m, s].forEach((v, i) => cols[i]?.scrollTo({ top: v * ITEM, behavior: 'smooth' })); };
</script>

<div class="veil" onclick={onclose} role="presentation"></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={t('Set a timer')} use:overlay={{ onclose, swipe: true }}>
	<div class="grab"></div>
	<div class="spread"><h2 class="row"><Icon name="clock" /> {t('Time')}</h2>{#if temp}<span class="chip"><Icon name="thermo" size={16} />{temp}</span>{/if}</div>
	<div class="wheels" data-noswipe>
		<div class="band"></div>
		{#each [H, M, M] as list, i}
			<div class="col" role="spinbutton" tabindex="0" aria-label={UNITS[i]} aria-valuemin={0} aria-valuemax={list.length - 1} aria-valuenow={[h, m, s][i]} onkeydown={(e) => key(e, i)} bind:this={cols[i]} onscroll={(e) => sync(i, e.currentTarget)}>
				<div class="pad"></div>
				{#each list as v}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
				<div class="item" class:sel={[h, m, s][i] === v} onclick={() => roll(i, v, true)}>{v}<small>{[t('h'), t('m'), t('s')][i]}</small></div>{/each}
				<div class="pad"></div>
			</div>
		{/each}
	</div>
	<div class="row presets">{#each presets as p}<button class="chip" onclick={() => set(p)}>{p >= 60 ? t('{n}h', { n: p / 60 }) : t('{n}m', { n: p })}</button>{/each}</div>
	<button class="btn solid caps block big" disabled={!h && !m && !s} onclick={() => onstart(h * 3600 + m * 60 + s)}>{t('Start')}</button>
</div>

<style>
	.veil { position: fixed; inset: 0; background: rgba(30, 18, 10, 0.35); backdrop-filter: blur(6px); z-index: 40; }
	.sheet { position: fixed; z-index: 41; left: 0; right: 0; margin-inline: auto; bottom: 0; width: min(480px, 100%); max-height: calc(100dvh - var(--safe-t) - 8px); overflow: auto; outline: none; background: var(--cream); border-radius: 28px 28px 0 0; padding: 10px 22px calc(env(safe-area-inset-bottom) + 22px); display: grid; gap: 18px; animation: rise 0.35s var(--ease); }
	@keyframes rise { from { transform: translateY(40px); opacity: 0; } }
	.grab { width: 42px; height: 4px; border-radius: 4px; background: var(--line-strong); justify-self: center; opacity: 0.5; }
	h2 { font-size: 20px; gap: 8px; }
	.wheels { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); height: 200px; mask-image: linear-gradient(transparent, #000 30%, #000 70%, transparent); }
	.band { position: absolute; left: 0; right: 0; top: 80px; height: 40px; background: color-mix(in srgb, var(--text) 7%, transparent); border-radius: 10px; pointer-events: none; }
	.col { overflow-y: scroll; scroll-snap-type: y mandatory; scroll-padding-top: 80px; /* the band: without it no wheel can rest on 0 */ scrollbar-width: none; text-align: center; overscroll-behavior: contain; }
	.col::-webkit-scrollbar { display: none; }
	.pad { height: 80px; }
	.item { height: 40px; line-height: 40px; scroll-snap-align: start; font-family: var(--serif); font-size: 20px; color: var(--muted); cursor: pointer; }
	.col:focus-visible { outline-offset: -3px; border-radius: 12px; }
	.item.sel { color: var(--text); font-size: 26px; font-weight: 500; }
	.item small { font-size: 13px; margin-left: 2px; }
	.presets { justify-content: center; }
	@media (max-height: 480px) { .sheet { gap: 8px; } .wheels { height: 120px; } .band { top: 40px; } .pad { height: 40px; } .col { scroll-padding-top: 40px; } }
	.big { min-height: 54px; font-size: 18px; letter-spacing: 0.1em; }
</style>
