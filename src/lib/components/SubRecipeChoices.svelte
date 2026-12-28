<script lang="ts">
	import { formatQuantity } from '$lib/format';
	import { t } from '$lib/i18n';
	import type { SubRecipeUse } from '$lib/server/sub-recipes';

	/** For a form that puts recipes on a shopping list: the recipes they use, to make (their ingredients go on) or to buy. */
	let { subs, scale = 1 }: { subs: SubRecipeUse[]; scale?: number } = $props();
</script>

{#if subs.length}
	<fieldset>
		<legend class="small">{t('Buying any of these ready-made?')}</legend>
		{#each subs as s (s.id)}
			<label class="small"><input type="checkbox" name="readyMade" value={s.id} />
				<span>{s.name} <span class="muted">{formatQuantity(s.share * scale)}×{#if s.assumed}{' · '}{t('counted as whole batches')}{/if}</span></span></label>
		{/each}
		<p class="small muted">{t('The ingredients of the others go on the list.')}</p>
	</fieldset>
{/if}

<style>
	fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 4px; }
	legend { padding: 0 0 4px; }
	label { display: flex; align-items: center; gap: 8px; min-height: 28px; }
	@media (pointer: coarse) { label { min-height: 44px; } }
</style>
