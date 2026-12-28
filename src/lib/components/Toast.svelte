<script lang="ts">
	import type { Snippet } from 'svelte';
	import { t } from '$lib/i18n';
	import Icon from './Icon.svelte';

	/** A line at the bottom of the screen. With `onclose` it stays until it's closed: anything to act on needs that time. */
	let { children, action, error = false, onclose }: { children: Snippet; action?: Snippet; error?: boolean; onclose?: () => void } = $props();
</script>

<div class="toast" class:error>
	<span class="said" role={error ? 'alert' : 'status'}>{@render children()}</span>
	{@render action?.()}
	{#if onclose}<button type="button" class="icon-btn" onclick={onclose} aria-label={t('Close')}><Icon name="x" size={16} /></button>{/if}
</div>

<style>
	.toast { position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; width: max-content; max-width: min(560px, calc(100vw - 24px)); background: var(--text); color: var(--surface); padding: 6px 10px 6px 18px; border-radius: 12px; box-shadow: var(--shadow); z-index: 40; animation: up 0.3s var(--ease); }
	.toast.error { background: var(--danger); }
	.said { flex: 1; min-width: 0; padding: 6px 8px 6px 0; overflow-wrap: anywhere; }
	.toast :global(.btn) { flex: none; color: inherit; border-color: color-mix(in srgb, var(--surface) 55%, transparent); }
	.icon-btn { flex: none; }
	.toast :global(:focus-visible) { outline-color: currentColor; }
	@media (hover: hover) { .toast :global(:is(.btn, .icon-btn):hover) { background: color-mix(in srgb, var(--surface) 16%, transparent); } }
	@keyframes up { from { transform: translate(-50%, 10px); opacity: 0; } }
</style>
