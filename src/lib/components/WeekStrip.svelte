<script lang="ts">
	import { t, locale } from '$lib/i18n';
	import { isoDate } from '$lib/format';
	import type { PlannedMeal } from '$lib/server/mealplan';

	let { plan, today }: { plan: PlannedMeal[]; today: string } = $props();

	const days = $derived.by(() => {
		const out: { date: string; label: string; items: PlannedMeal[] }[] = [];
		const d = new Date(today + 'T12:00:00');
		for (let i = 0; i < 7; i++) {
			const iso = isoDate(d);
			out.push({ date: iso, label: i === 0 ? t('Today') : d.toLocaleDateString(locale(), { weekday: 'short' }), items: plan.filter((p) => p.date === iso) });
			d.setDate(d.getDate() + 1);
		}
		return out;
	});
</script>

<section class="week bleed" aria-label={t('This week')}>
	{#each days as d}
		<a class="day" class:today={d.date === today} href="/plan?week={d.date}">
			<span class="eyebrow">{d.label}</span>
			{#if d.items.length}
				{#each d.items.slice(0, 2) as it}<span class="dish serif">{it.name ?? it.title}</span>{/each}
				{#if d.items.length > 2}<span class="muted small">{t('+{n} more', { n: d.items.length - 2 })}</span>{/if}
			{:else}
				<span class="muted small">—</span>
			{/if}
		</a>
	{/each}
</section>

<style>
	.week { display: grid; grid-template-columns: repeat(7, minmax(110px, 1fr)); gap: 8px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
	.day { display: grid; align-content: start; gap: 4px; padding: 12px; border-radius: var(--r); border: 1px solid var(--line); text-decoration: none; min-height: 92px; }
	.day.today { background: var(--surface); border-color: var(--text); }
	.dish { font-size: 14px; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
