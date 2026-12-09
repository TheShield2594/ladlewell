<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
</script>

<svelte:head><title>Join · {data.site}</title></svelte:head>
<form method="POST" use:enhance class="stack">
	<h1 class="title">Join the kitchen</h1>
	{#if data.invitedBy}<p class="muted center">{data.invitedBy} invited you to {data.site}.</p>{/if}
	<label class="field"><span>Your name</span><input class="input" name="name" autocomplete="name" required value={form?.name ?? ''} /></label>
	<label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required value={form?.email ?? ''} /></label>
	<label class="field"><span>Password</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required /></label>
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	<button class="btn solid block caps">Create account</button>
	<p class="small muted center">Already have one? <a href="/login">Sign in</a></p>
</form>

<style>
	.title { text-align: center; font-size: 28px; }
	.center { text-align: center; }
	.err { color: var(--danger); font-size: 14px; }
</style>
