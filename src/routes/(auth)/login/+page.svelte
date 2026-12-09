<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	let { data, form } = $props();
	const next = $derived(page.url.searchParams.get('next'));
</script>

<svelte:head><title>Sign in · Ladlewell</title></svelte:head>
<div class="stack">
	<h1 class="title">Welcome back</h1>
	{#if data.error}<p class="err" role="alert">{data.error}</p>{/if}
	{#if data.oidc}
		<a class="btn solid block caps" href="/auth/oidc{next ? `?next=${encodeURIComponent(next)}` : ''}">Sign in with {data.oidc.name}</a>
		{#if !data.firstRun || data.ldap}<p class="or small muted"><span>or</span></p>{/if}
	{/if}
	{#if !data.firstRun || data.ldap}
		<form method="POST" use:enhance class="stack">
			<label class="field"><span>{data.ldap ? 'Email or user name' : 'Email'}</span><input class="input" name="email" type={data.ldap ? 'text' : 'email'} autocomplete="username" autocapitalize="none" required value={form?.email ?? ''} /></label>
			<label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required /></label>
			{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
			<button class="btn {data.oidc ? '' : 'solid'} block caps">Sign in</button>
		</form>
	{/if}
	<p class="small muted" style="text-align:center"><a href="/forgot">Forgot your password?</a>{#if data.allowSignup} New here? <a href="/register">Create an account</a>{/if}</p>
</div>

<style>
	.title { text-align: center; font-size: 28px; }
	.err { color: var(--danger); font-size: 14px; }
	.or { display: flex; align-items: center; gap: 12px; margin: 0; }
	.or::before, .or::after { content: ''; flex: 1; border-top: 1px solid var(--line); }
</style>
