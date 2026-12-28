<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { t } from '$lib/i18n';
	let { data, form } = $props();
</script>

<svelte:head><title>{t('New password')} · Ladlewell</title></svelte:head>
<form method="POST" use:enhance class="stack">
	<h1 class="title">{t('New password')}</h1>
	<p class="muted center">{t('Hi {name}. Choose a new password to sign in.', { name: data.name })}</p>
	<label class="field"><span>{t('New password')}</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required /></label>
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	<button class="btn solid block caps">{t('Save and sign in')}</button>
</form>

<style>
	.title { text-align: center; font-size: 28px; }
	.center { text-align: center; }
	.err { color: var(--danger); font-size: 14px; }
</style>
