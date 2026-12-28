<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { formAlert } from '$lib/enhance.svelte';
	import { t } from '$lib/i18n';
	import Icon from './Icon.svelte';

	afterNavigate(() => formAlert.clear());
</script>

{#if formAlert.message}
	<div class="alert" role="alert">
		<p>{formAlert.message}</p>
		<button class="icon-btn" onclick={formAlert.clear} aria-label={t('Close')}><Icon name="x" size={16} /></button>
	</div>
{/if}

<style>
	/* Over sheets and dialogs too: the form that failed may be in one. */
	.alert { position: fixed; z-index: 60; top: calc(var(--safe-t) + 12px); left: 50%; transform: translateX(-50%); width: max-content; max-width: min(560px, calc(100vw - 24px)); display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 18px; border-radius: 16px; background: var(--surface); color: var(--danger); border: 1px solid var(--danger); box-shadow: var(--shadow); }
	p { margin: 0; font-size: 14px; }
	.icon-btn { flex: none; }
</style>
