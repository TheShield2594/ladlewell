<script lang="ts">
	import { enhance } from '$app/forms';
	let { form } = $props();
</script>

<svelte:head><title>Set up · Ladlewell</title></svelte:head>
<form method="POST" use:enhance class="stack">
	<div class="stack" style="gap:6px;text-align:center">
		<h1 style="font-size:28px">Set up your kitchen</h1>
		<p class="muted">Create the first account. It can invite the rest of the household later.</p>
	</div>
	<label class="field"><span>Your name</span><input class="input" name="name" autocomplete="name" required value={form?.name ?? ''} /></label>
	<label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required value={form?.email ?? ''} /></label>
	<label class="field"><span>Password</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required /></label>
	{#if form?.error}<p style="color:var(--danger);font-size:14px" role="alert">{form.error}</p>{/if}
	<button class="btn solid block caps">Create account</button>
	<p class="muted small" style="text-align:center">Coming from Mealie? You’ll be able to bring everything over next.</p>
</form>
