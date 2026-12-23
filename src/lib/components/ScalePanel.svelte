<script lang="ts">
	import { t } from '$lib/i18n';
	import { convertAmount, formatQuantity, foodFor, physicalOf, unitFor, type UnitSystem } from '$lib/format';
	import { cleanScale, panScale, type PanShape } from '$lib/scaling';
	import type { Ingredient } from '$lib/types';

	let {
		ingredients,
		servings,
		scale,
		units,
		onscale,
		onclose
	}: {
		/** The ones with an amount */
		ingredients: Ingredient[];
		servings: number | null;
		scale: number;
		units: UnitSystem;
		onscale: (n: number) => void;
		onclose: () => void;
	} = $props();

	const PRESETS = [0.5, 1, 2, 3];
	const decimal = (s: string) => Number(s.trim().replace(',', '.'));

	let which = $state(0);
	let have = $state('');
	const chosen = $derived(ingredients[Math.min(which, ingredients.length - 1)]);
	/** What the recipe asks for, in the units on screen. */
	const asks = $derived(units === 'original' ? { quantity: chosen.quantity, unit: chosen.unit } : convertAmount(chosen.quantity, chosen.unit, units, physicalOf(chosen.meta)));

	let from = $state<{ shape: PanShape; a: string; b: string }>({ shape: 'round', a: '', b: '' });
	let to = $state<{ shape: PanShape; a: string; b: string }>({ shape: 'round', a: '', b: '' });
	const pan = (p: typeof from) => ({ shape: p.shape, a: decimal(p.a) || 0, b: decimal(p.b) || 0 });
	const panFactor = $derived(panScale(pan(from), pan(to)));
</script>

<div class="stack" style="gap:16px">
	<div class="spread">
		<h2>{t('Scale the recipe')}</h2>
		<b class="serif" role="status">{formatQuantity(scale)}×{#if servings}{' · '}{t('serves {n}', { n: formatQuantity(servings * scale) })}{/if}</b>
	</div>
	<div class="row" style="gap:6px">
		{#each PRESETS as p (p)}<button type="button" class="chip" aria-pressed={scale === p} onclick={() => onscale(p)}>{formatQuantity(p)}×</button>{/each}
		<input class="input times" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="1.5" aria-label={t('Multiply by')} value={PRESETS.includes(scale) ? '' : String(scale)} onchange={(e) => { if (decimal(e.currentTarget.value) > 0) onscale(cleanScale(e.currentTarget.value)); }} />
	</div>

	<form class="part" onsubmit={(e) => { e.preventDefault(); if (decimal(have) > 0 && asks.quantity) onscale(decimal(have) / asks.quantity); }}>
		<h3>{t('By what you have')}</h3>
		<select class="select" bind:value={which} aria-label={t('Ingredient')}>{#each ingredients as i, n}<option value={n}>{foodFor(i.food, i.quantity, i.meta) || i.note}</option>{/each}</select>
		<div class="row nowrap">
			<input class="input" inputmode="decimal" autocomplete="off" bind:value={have} aria-label={t('Amount you have')} placeholder={asks.quantity ? String(Math.round(asks.quantity * 100) / 100) : ''} />
			{#if asks.unit}<span>{unitFor(asks.unit, 2, asks.unit === chosen.unit ? chosen.meta : undefined)}</span>{/if}
			<button class="btn sm" disabled={!(decimal(have) > 0)}>{t('Set')}</button>
		</div>
	</form>

	<form class="part" onsubmit={(e) => { e.preventDefault(); if (panFactor) onscale(panFactor); }}>
		<h3>{t('For another pan')}</h3>
		{#each [{ p: from, label: t('The recipe’s pan') }, { p: to, label: t('Your pan') }] as { p, label }}
			<fieldset>
				<legend class="small muted">{label}</legend>
				<div class="row nowrap">
					<select class="select" bind:value={p.shape} aria-label={t('Shape')}>
						<option value="round">{t('Round')}</option><option value="square">{t('Square')}</option><option value="rect">{t('Rectangle')}</option>
					</select>
					<input class="input" inputmode="decimal" autocomplete="off" bind:value={p.a} aria-label={p.shape === 'round' ? t('Across') : t('Length')} placeholder={p.shape === 'round' ? t('Across') : t('Length')} />
					{#if p.shape === 'rect'}<input class="input" inputmode="decimal" autocomplete="off" bind:value={p.b} aria-label={t('Width')} placeholder={t('Width')} />{/if}
				</div>
			</fieldset>
		{/each}
		<div class="spread"><span class="small muted">{t('In cm or inches, the same for both.')}</span><button class="btn sm" disabled={!panFactor}>{t('Set')}{panFactor ? ` ${formatQuantity(panFactor)}×` : ''}</button></div>
	</form>
	<button type="button" class="btn solid" onclick={onclose}>{t('Done')}</button>
</div>

<style>
	h2 { font-size: 20px; }
	h3 { font-size: 16px; }
	.times { width: 84px; min-height: 38px; padding: 4px 10px; }
	.part { display: grid; gap: 8px; padding-top: 14px; border-top: 1px solid var(--line); }
	.nowrap { flex-wrap: nowrap; gap: 8px; }
	.nowrap .input { min-width: 0; flex: 1; }
	.nowrap .select { width: auto; flex: 0 1 auto; }
	fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
	legend { padding: 0 0 4px; }
</style>
