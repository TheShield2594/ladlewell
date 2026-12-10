<script lang="ts">
	import { t } from '$lib/i18n';
	import { RECIPE_SWITCHES, type RecipeSwitch } from '$lib/types';

	/** Checkboxes named after each switch ("on" when ticked), as the recipe, household and bulk forms read them. */
	let { values, only }: { values: Record<RecipeSwitch, boolean>; only?: readonly RecipeSwitch[] } = $props();
	const label = (k: RecipeSwitch): string =>
		({
			public: t('Public: anyone with the share link can see it'),
			showAssets: t('Show attachments'),
			landscapeView: t('Landscape view: a wide photo across the top'),
			disableComments: t('Turn off notes and comments'),
			disableAmounts: t('Don’t scale amounts'),
			hideNutrition: t('Hide nutrition'),
			locked: t('Locked: only the owner and admins can edit or delete')
		})[k];
</script>

{#each only ?? RECIPE_SWITCHES as k (k)}
	<label class="row small sw"><input type="checkbox" name={k} checked={values[k]} /> {label(k)}</label>
{/each}

<style>
	.sw { flex-wrap: nowrap; align-items: flex-start; }
	.sw input { margin-top: 3px; flex: none; }
</style>
