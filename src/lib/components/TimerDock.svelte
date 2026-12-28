<script lang="ts">
	import { page } from '$app/state';
	import { formatClock } from '$lib/format';
	import { t } from '$lib/i18n';
	import { timerHref, timers } from '$lib/timers.svelte';
	import Icon from './Icon.svelte';

	/** Cook mode shows its own timers, and those of other recipes among them. */
	const shown = $derived(page.route.id?.endsWith('/cook') ? [] : timers.elsewhere());
</script>

<p class="visually-hidden" role="status">{timers.announcement}</p>
{#if shown.length}
	<ul class="dock" aria-label={t('Timer')}>
		{#each shown as { recipe, timer } (`${recipe.slug}:${timer.key}`)}
			<li class:done={timer.done}>
				<a href={timerHref(recipe, timer)}><Icon name="clock" size={15} /><span class="what">{recipe.name} · {timer.label}</span><b>{formatClock(timers.remaining(timer))}</b></a>
				{#if timer.done}<button class="icon-btn" onclick={() => timers.remove(recipe.slug, timer.key)} aria-label={t('Close')}><Icon name="x" size={15} /></button>{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.dock { position: fixed; z-index: 25; right: 18px; bottom: calc(var(--safe-b) + 18px); display: grid; gap: 6px; justify-items: end; list-style: none; margin: 0; padding: 0; max-width: min(340px, calc(100vw - 24px)); pointer-events: none; }
	li { display: flex; align-items: center; max-width: 100%; min-height: 40px; border-radius: 999px; background: var(--surface); border: 1px solid var(--line-strong); box-shadow: var(--shadow); font-size: 13px; pointer-events: auto; }
	a { display: flex; align-items: center; gap: 7px; min-width: 0; padding: 9px 14px; color: inherit; text-decoration: none; }
	.what { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	b { font-variant-numeric: tabular-nums; }
	.done { border-color: var(--ember-text); color: var(--ember-text); font-weight: 600; }
	.done a { padding-right: 4px; }
	.icon-btn { flex: none; }
	/* Above the tab bar, or the bar of buttons that takes its place. */
	@media (max-width: 900px) { .dock { right: 12px; bottom: calc(var(--tabs-gap) + var(--tabs-h) + 14px); } }
	@media print { .dock { display: none; } }
</style>
