<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { t } from '$lib/i18n';
	let { data, form } = $props();
	const f = $derived(form as { sent?: boolean; error?: string; email?: string } | null);
</script>

<svelte:head><title>{t('Forgot password')} · Ladlewell</title></svelte:head>
{#if f?.sent}
	<div class="stack">
		<h1 class="title">{t('Check your email')}</h1>
		<p class="muted center">{t('If that address has an account, a reset link is on its way. It works for two hours.')}</p>
		<a class="btn block" href="/login">{t('Back to sign in')}</a>
	</div>
{:else}
	<form method="POST" use:enhance class="stack">
		<h1 class="title">{t('Forgot your password?')}</h1>
		{#if data.mail}
			<p class="muted center">{t('We’ll email you a link to choose a new one.')}</p>
			<label class="field"><span>{t('Email')}</span><input class="input" name="email" type="email" autocomplete="username" required value={f?.email ?? ''} /></label>
			{#if f?.error}<p class="err" role="alert">{f.error}</p>{/if}
			<button class="btn solid block caps">{t('Send reset link')}</button>
		{:else}
			<p class="muted center">{t('This server can’t send email. Ask an admin: they can make a reset link for you in Settings → Household.')}</p>
		{/if}
		<a class="small center" href="/login">{t('Back to sign in')}</a>
	</form>
{/if}

<style>
	.title { text-align: center; font-size: 28px; }
	.center { text-align: center; }
	.err { color: var(--danger); font-size: 14px; }
</style>
