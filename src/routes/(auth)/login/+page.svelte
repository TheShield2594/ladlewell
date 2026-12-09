<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
</script>

<svelte:head><title>Sign in · Ladlewell</title></svelte:head>
<form method="POST" use:enhance class="stack">
	<h1 class="title">Welcome back</h1>
	<label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required value={form?.email ?? ''} /></label>
	<label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required /></label>
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	<button class="btn solid block caps">Sign in</button>
	<p class="small muted" style="text-align:center">Forgot your password? Ask an admin for a reset link.{#if data.allowSignup} New here? <a href="/register">Create an account</a>{/if}</p>
</form>

<style>
	.title { text-align: center; font-size: 28px; }
	.err { color: var(--danger); font-size: 14px; }
</style>
