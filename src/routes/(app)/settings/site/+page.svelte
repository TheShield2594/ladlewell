<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	let { data, form: raw } = $props();
	const form = $derived(raw as { saved?: boolean; actionsSaved?: boolean; actionsError?: string; smtpSaved?: boolean; smtpTest?: string; smtpError?: string } | null);
	let rows = $state(data.actions.length ? data.actions.map((a) => ({ ...a })) : [{ label: '', url: '' }]);
</script>

<svelte:head><title>Site · Settings · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>Site</h2>
	<form method="POST" action="?/site" use:enhance class="stack">
		<label class="field"><span>Name shown in the browser tab and on sign-in</span><input class="input" name="name" value={data.site.name} maxlength="60" /></label>
		<label class="row"><input type="checkbox" name="allowSignup" checked={data.site.allowSignup} /> Let anyone with the address create an account</label>
		<p class="small muted">Leave this off and use invite links from Household instead, unless Ladlewell is only reachable on your home network.</p>
		<div class="row"><button class="btn sm solid">Save</button>{#if form?.saved}<span class="small muted">Saved.</span>{/if}</div>
	</form>
</section>

<section class="card pane stack">
	<h2>Email</h2>
	<p class="muted">Used for “Forgot password” and emailed invites. Any SMTP provider works (Fastmail, Gmail app passwords, Postmark, a home relay…).</p>
	{#if data.smtpFromEnv}
		<p class="small">Set by the <code class="mono">SMTP_*</code> environment variables on this server; they win over anything saved here.</p>
	{/if}
	<form method="POST" action="?/smtp" use:enhance={() => ({ update }) => update({ reset: false })} class="stack">
		<div class="row">
			<label class="field" style="flex:3;min-width:200px"><span>Server</span><input class="input" name="host" value={data.smtp.host} placeholder="smtp.example.com" /></label>
			<label class="field" style="flex:1;min-width:90px"><span>Port</span><input class="input" name="port" type="number" value={data.smtp.port} placeholder="587" /></label>
			<label class="field" style="flex:2;min-width:150px"><span>Security</span>
				<select class="select" name="security">
					<option value="starttls" selected={data.smtp.security === 'starttls'}>STARTTLS (587)</option>
					<option value="tls" selected={data.smtp.security === 'tls'}>TLS (465)</option>
					<option value="none" selected={data.smtp.security === 'none'}>None (local relay)</option>
				</select>
			</label>
		</div>
		<div class="row">
			<label class="field" style="flex:1;min-width:180px"><span>User name</span><input class="input" name="user" value={data.smtp.user} autocomplete="off" /></label>
			<label class="field" style="flex:1;min-width:180px"><span>Password</span><input class="input" name="password" type="password" autocomplete="new-password" placeholder={data.smtp.hasPassword ? 'Saved; leave blank to keep' : ''} /></label>
		</div>
		{#if data.smtp.hasPassword}<label class="row small"><input type="checkbox" name="clearPassword" /> Forget the saved password</label>{/if}
		<label class="field"><span>From</span><input class="input" name="from" value={data.smtp.from} placeholder="Ladlewell <recipes@example.com>" /></label>
		<div class="row"><button class="btn sm solid">Save email settings</button>{#if form?.smtpSaved}<span class="small muted">Saved.</span>{/if}</div>
	</form>
	<form method="POST" action="?/testMail" use:enhance class="row">
		<input class="input" style="flex:1;min-width:200px" name="to" type="email" placeholder="Send a test to {data.user?.email}" />
		<button class="btn sm">Send test email</button>
	</form>
	{#if form?.smtpTest}<p class="ok small">{form.smtpTest}</p>{/if}
	{#if form?.smtpError}<p class="err small">{form.smtpError}</p>{/if}
</section>

<section class="card pane stack">
	<h2>Recipe actions</h2>
	<p class="muted">Custom links in every recipe’s ⋯ menu, like Mealie’s recipe actions. Use <code class="mono">{'{name}'}</code>, <code class="mono">{'{slug}'}</code>, <code class="mono">{'{id}'}</code> or <code class="mono">{'{url}'}</code> (the source page).</p>
	<form method="POST" action="?/recipeActions" use:enhance={() => ({ update }) => update({ reset: false })} class="stack">
		{#each rows as row, i}
			<div class="row" style="flex-wrap:nowrap">
				<input class="input" style="flex:1" name="label" placeholder="Label, e.g. Find on YouTube" bind:value={row.label} />
				<input class="input" style="flex:2" name="url" placeholder={'https://www.youtube.com/results?search_query={name}'} bind:value={row.url} />
				<button type="button" class="icon-btn" aria-label="Remove" onclick={() => (rows = rows.filter((_, j) => j !== i))}><Icon name="x" size={16} /></button>
			</div>
		{/each}
		<div class="row">
			<button type="button" class="btn sm ghost" onclick={() => (rows = [...rows, { label: '', url: '' }])}><Icon name="plus" size={16} /> Add a link</button>
			<button class="btn sm solid">Save actions</button>
			{#if form?.actionsSaved}<span class="small muted">Saved.</span>{/if}
			{#if form?.actionsError}<span class="small err">{form.actionsError}</span>{/if}
		</div>
	</form>
</section>
