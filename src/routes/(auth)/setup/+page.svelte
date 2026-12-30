<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { t } from '$lib/i18n';
	let { form } = $props();
</script>

<svelte:head><title>{t('Set up')} · Ladlewell</title></svelte:head>
<form method="POST" use:enhance class="stack">
	<div class="stack" style="gap:6px;text-align:center">
		<h1 style="font-size:28px">{t('Set up your kitchen')}</h1>
		<p class="muted">{t('Create the first account. It can invite the rest of the household later.')}</p>
	</div>
	<label class="field"><span>{t('Setup code')}</span><input class="input mono" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required aria-describedby="code-hint" value={form?.code ?? ''} /><span id="code-hint" class="muted small">{t('In the server’s log, to show the server is yours. With Docker:')} <code class="mono">docker logs ladlewell</code></span></label>
	<label class="field"><span>{t('Your name')}</span><input class="input" name="name" autocomplete="name" required value={form?.name ?? ''} /></label>
	<label class="field"><span>{t('Email')}</span><input class="input" name="email" type="email" autocomplete="username" required value={form?.email ?? ''} /></label>
	<label class="field"><span>{t('User name')} <span class="muted small">{t('optional, for signing in')}</span></span><input class="input" name="username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40" minlength="2" value={form?.username ?? ''} /></label>
	<label class="field"><span>{t('Password')}</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required /></label>
	{#if form?.error}<p style="color:var(--danger);font-size:14px" role="alert">{form.error}</p>{/if}
	<button class="btn solid block caps">{t('Create account')}</button>
	<p class="muted small" style="text-align:center">{t('Coming from Mealie? You’ll be able to bring everything over next.')}</p>
</form>
