<script lang="ts">
	import Icon from './Icon.svelte';
	import { t, tn } from '$lib/i18n';
	let { value, name }: { value: number | null; name: string } = $props();
	let hover = $state(0);
	const shown = $derived(hover || value || 0);
</script>

<span class="stars" role="group" aria-label={t('Rating')} onmouseleave={() => (hover = 0)}>
	{#each [1, 2, 3, 4, 5] as n}
		<button {name} value={value === n ? 0 : n} onmouseenter={() => (hover = n)} aria-label={tn('{n} star', '{n} stars', n)} aria-pressed={value === n}>
			<Icon name="star" size={17} fill={shown >= n - 0.25} />
		</button>
	{/each}
</span>

<style>
	.stars { display: inline-flex; }
	button { border: 0; background: none; padding: 2px; cursor: pointer; color: var(--text); }
	@media (pointer: coarse) {
		.stars { margin-left: -8px; }
		button { padding: 10px 7px; }
	}
</style>
