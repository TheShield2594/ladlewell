<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { t } from '$lib/i18n';
	let { data, form } = $props();
</script>

<svelte:head><title>{t('Join')} · {data.site}</title></svelte:head>
<form method="POST" use:enhance class="stack">
	<h1 class="title">{t('Join the kitchen')}</h1>
	{#if data.invitedBy}<p class="muted center">{t('{name} invited you to {site}.', { name: data.invitedBy, site: data.site })}</p>{/if}
	<label class="field"><span>{t('Your name')}</span><input class="input" name="name" autocomplete="name" required value={form?.name ?? ''} /></label>
	<label class="field"><span>{t('Email')}</span><input class="input" name="email" type="email" autocomplete="username" required value={form?.email ?? ''} /></label>
	<label class="field"><span>{t('User name')} <span class="muted small">{t('optional, for signing in')}</span></span><input class="input" name="username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40" minlength="2" value={form?.username ?? ''} /></label>
	<label class="field"><span>{t('Password')}</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required /></label>
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	<button class="btn solid block caps">{t('Create account')}</button>
	<p class="small muted center">{t('Already have one?')} <a href="/login">{t('Sign in')}</a></p>
</form>

<style>
	.title { text-align: center; font-size: 28px; }
	.center { text-align: center; }
	.err { color: var(--danger); font-size: 14px; }
</style>
