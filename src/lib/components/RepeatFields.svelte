<script lang="ts">
	import { t } from '$lib/i18n';
	import { defaultUntil, type Repeat } from '$lib/repeat';

	/** Whether a planned meal comes round again, and until when. Sent as `repeat` and `until` when inside a form. */
	let { start, repeat = $bindable(''), until = $bindable('') }: { start: string; repeat?: Repeat | ''; until?: string } = $props();
	$effect(() => { until = repeat && start ? defaultUntil(start, repeat) : ''; });
</script>

<div class="repeat">
	<label class="field"><span>{t('Repeat')}</span>
		<select class="select" name="repeat" aria-label={t('Repeat')} bind:value={repeat}>
			<option value="">{t('Just once')}</option>
			<option value="daily">{t('Every day')}</option>
			<option value="weekly">{t('Every week')}</option>
			<option value="biweekly">{t('Every two weeks')}</option>
			<option value="monthly">{t('Every month')}</option>
		</select>
	</label>
	{#if repeat}<label class="field"><span>{t('Until')}</span><input class="input" type="date" name="until" min={start} bind:value={until} required /></label>{/if}
</div>

<style>
	.repeat { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
	.repeat .input, .repeat .select { min-width: 0; width: 100%; }
</style>
