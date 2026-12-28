<script lang="ts">
	import { enhance, formAlert } from '$lib/enhance.svelte';
	import { t } from '$lib/i18n';
	import Toast from './Toast.svelte';

	/** What a page's form just removed, with an Undo that posts the ids to the page's `restore` action. */
	let { removed }: { removed: { ids: string[]; name: string } } = $props();
	let closed = $state.raw<unknown>(null);
</script>

{#if closed !== removed}
	<Toast onclose={() => (closed = removed)}>
		{t('Removed {name}.', { name: removed.name })}
		{#snippet action()}
			<form method="POST" action="?/restore" use:enhance={() => async ({ result, update }) => { await update(); if (result.type === 'failure') formAlert.say(t('That can’t be undone any more.')); }}>
				{#each removed.ids as id (id)}<input type="hidden" name="id" value={id} />{/each}
				<button class="btn sm">{t('Undo')}</button>
			</form>
		{/snippet}
	</Toast>
{/if}
