<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import Logo from '$lib/components/Logo.svelte';
	let { data, form } = $props();
	const icalUrl = $derived(data.ical ? `${page.url.origin}/ical/${data.ical}.ics` : '');
	const when = (s: string) => new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
</script>

<svelte:head><title>Settings · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>You</h2>
	<form method="POST" action="?/profile" use:enhance class="grid2">
		<label class="field"><span>Name</span><input class="input" name="name" value={data.user?.name} required /></label>
		<label class="field"><span>Email</span><input class="input" name="email" type="email" value={data.user?.email} required /></label>
		<div class="row">
			<button class="btn sm">Save</button>
			{#if form?.profileSaved}<span class="muted small">Saved.</span>{/if}
			{#if form?.profileError}<span class="err small">{form.profileError}</span>{/if}
		</div>
	</form>
	<hr class="rule" />
	<form method="POST" action="?/password" use:enhance class="grid2">
		<label class="field"><span>Current password</span><input class="input" name="current" type="password" autocomplete="current-password" required /></label>
		<label class="field"><span>New password</span><input class="input" name="next" type="password" minlength="8" autocomplete="new-password" required /></label>
		<div class="row">
			<button class="btn sm">Change password</button>
			{#if form?.pwSaved}<span class="muted small">Changed. Other devices were signed out.</span>{/if}
			{#if form?.pwError}<span class="err small">{form.pwError}</span>{/if}
		</div>
	</form>
</section>

<section class="card pane stack">
	<h2>Calendar feed</h2>
	<p class="muted">Subscribe to your meal plan in Apple Calendar, Google Calendar or Outlook. Anyone with the link can see your plan, so keep it private.</p>
	{#if data.ical}
		<div class="ok copy"><code>{icalUrl}</code></div>
		<div class="row">
			<button class="btn sm" onclick={() => navigator.clipboard?.writeText(icalUrl)}><Icon name="link" size={16} /> Copy link</button>
			<form method="POST" action="?/ical" use:enhance><button class="btn sm ghost">New link</button></form>
			<form method="POST" action="?/icalOff" use:enhance><button class="btn sm ghost danger">Turn off</button></form>
		</div>
	{:else}
		<form method="POST" action="?/ical" use:enhance><button class="btn sm"><Icon name="calendar" size={16} /> Create calendar link</button></form>
	{/if}
</section>

<section class="card pane stack">
	<h2>API tokens</h2>
	<p class="muted">For scripts, Home Assistant and other apps. Send it as <code class="mono">Authorization: Bearer …</code>. See the <a href="/api/docs">API reference</a>.</p>
	{#if form?.newToken}
		<div class="ok stack" style="gap:6px"><span>Copy this now. You won’t see it again.</span><code class="mono">{form.newToken}</code></div>
	{/if}
	{#if data.tokens.length}
		<ul class="rows">
			{#each data.tokens as t (t.id)}
				<li>
					<span class="grow"><span class="serif">{t.name}</span><br /><span class="small muted">Made {when(t.created_at)} · {t.last_used_at ? `last used ${when(t.last_used_at)}` : 'never used'}</span></span>
					<form method="POST" action="?/revoke" use:enhance={({ cancel }) => { if (!confirm(`Revoke “${t.name}”? Apps using it will stop working.`)) cancel(); }}>
						<input type="hidden" name="id" value={t.id} /><button class="btn sm ghost danger">Revoke</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}
	<form method="POST" action="?/token" use:enhance class="row">
		<input class="input" style="flex:1;min-width:180px" name="name" placeholder="What’s it for? e.g. Home Assistant" />
		<button class="btn sm solid">Create token</button>
	</form>
</section>

<section class="card pane stack">
	<h2>Your data</h2>
	<p class="muted">{data.stats?.recipes} recipes, {data.stats?.photos} photos, cooked {data.stats?.cooked} times, {data.stats?.planned} planned meals.</p>
	<div class="row">
		<a class="btn sm" href="/api/export" download><Icon name="download" size={16} /> Export recipes (.zip)</a>
		<a class="btn sm" href="/import"><Icon name="upload" size={16} /> Import</a>
		<a class="btn sm ghost" href="/organize">Organize tags, foods and units</a>
	</div>
</section>

<section class="about">
	<Logo size={26} />
	<p class="small muted">Self-hosted. Your recipes stay on your server.</p>
	<form method="POST" action="/logout" onsubmit={() => navigator.serviceWorker?.controller?.postMessage('clear')}><button class="btn sm ghost"><Icon name="logout" size={16} /> Sign out</button></form>
</section>

<style>
	code { font-size: 14px; padding: 2px 6px; border-radius: 6px; background: var(--surface); }
	.about { display: grid; justify-items: center; gap: 8px; padding: 20px 0; }
</style>
