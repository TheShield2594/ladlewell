<script lang="ts">
	import { onMount } from 'svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { t, tn } from '$lib/i18n';
	let { data } = $props();
	let job = $state(data.job);
	onMount(() => {
		const timer = setInterval(async () => {
			if (job.status !== 'running') return clearInterval(timer);
			const res = await fetch(`/api/imports/${job.id}`);
			if (res.ok) job = await res.json();
		}, 900);
		return () => clearInterval(timer);
	});
	const s = $derived(job.summary);
	const count = $derived(s ? s.created + s.updated + s.skipped + s.failed : 0);
</script>

<svelte:head><title>{t('Importing')} · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:24px;max-width:720px">
	<div class="hero" class:running={job.status === 'running'}>
		<span class="mark"><Logo size={72} word={false} builtin /></span>
		<div class="stack" style="gap:6px">
			<p class="eyebrow">{data.label}</p>
			<h1>{job.status === 'running' ? t('Ladling it over…') : job.status === 'done' ? t('All in the pot') : t('That didn’t go to plan')}</h1>
			<p class="muted">{job.status === 'running' ? tn('{n} recipe so far. You can leave this page; it keeps going.', '{n} recipes so far. You can leave this page; it keeps going.', count) : ''}</p>
		</div>
	</div>
	{#if s}
		<div class="stats">
			<div><b class="display">{s.created}</b><span>{t('new')}</span></div>
			<div><b class="display">{s.updated}</b><span>{t('updated')}</span></div>
			<div><b class="display">{s.skipped}</b><span>{t('already here')}</span></div>
			<div><b class="display">{s.images}</b><span>{t('photos')}</span></div>
			{#if s.mealPlan}<div><b class="display">{s.mealPlan}</b><span>{t('planned meals')}</span></div>{/if}
			{#if s.shoppingItems}<div><b class="display">{s.shoppingItems}</b><span>{t('list items')}</span></div>{/if}
			{#if s.pantry}<div><b class="display">{s.pantry}</b><span>{t('pantry items')}</span></div>{/if}
			{#if s.failed}<div class="bad"><b class="display">{s.failed}</b><span>{t('couldn’t read')}</span></div>{/if}
		</div>
	{/if}
	{#if job.log.length}
		<ul class="log small">{#each job.log as l}<li class:bad={l.startsWith('✕')}>{l}</li>{/each}</ul>
	{/if}
	{#if job.status !== 'running'}
		<div class="row"><a class="btn solid" href="/">{t('See your recipes')}</a><a class="btn" href="/import">{t('Import more')}</a></div>
	{/if}
</div>

<style>
	.hero { display: flex; align-items: center; gap: 22px; }
	.mark { display: inline-block; transform-origin: 38% 70%; }
	.running .mark { animation: stir 1.6s ease-in-out infinite; }
	@keyframes stir { 0%, 100% { transform: rotate(-10deg); } 50% { transform: rotate(10deg); } }
	.stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; }
	.stats div { display: grid; padding: 14px 16px; border-radius: 14px; background: var(--surface); }
	.stats b { font-size: 40px; line-height: 1; font-weight: 400; }
	.stats span { color: var(--muted); font-size: 13px; }
	.bad { color: var(--danger); }
	.log { list-style: none; margin: 0; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--line); max-height: 300px; overflow: auto; display: grid; gap: 4px; }
</style>
