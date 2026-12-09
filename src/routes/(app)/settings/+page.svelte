<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	import Logo from '$lib/components/Logo.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>Settings · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:24px;max-width:780px">
	<h1>Settings</h1>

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

	{#if data.user?.isAdmin}
		<section class="card pane stack">
			<h2>Household</h2>
			<ul class="members">
				{#each data.members as m (m.id)}
					<li>
						<span class="avatar">{m.name[0]}</span>
						<span class="stack" style="gap:0;flex:1"><span class="serif">{m.name}{m.is_admin ? ' · admin' : ''}</span><span class="small muted">{m.email}</span></span>
						{#if m.id !== data.user.id}
							<form method="POST" action="?/removeMember" use:enhance={({ cancel }) => { if (!confirm(`Remove ${m.name}?`)) cancel(); }}><input type="hidden" name="id" value={m.id} /><button class="icon-btn" aria-label="Remove {m.name}"><Icon name="trash" size={16} /></button></form>
						{/if}
					</li>
				{/each}
			</ul>
			<form method="POST" action="?/invite" use:enhance class="row">
				<input class="input" style="flex:1;min-width:160px" name="name" placeholder="Name" />
				<input class="input" style="flex:2;min-width:200px" name="email" type="email" placeholder="Email" required />
				<label class="row small"><input type="checkbox" name="admin" /> Admin</label>
				<button class="btn sm solid">Add</button>
			</form>
			{#if form?.invited}<p class="ok">Account made for <b>{form.invited.email}</b>. Temporary password: <code>{form.invited.temp}</code>. Ask them to change it in Settings.</p>{/if}
			{#if form?.memberError}<p class="err small">{form.memberError}</p>{/if}
		</section>
	{/if}

	<section class="card pane stack">
		<h2>Your data</h2>
		<p class="muted">{data.stats?.recipes} recipes, {data.stats?.photos} photos, cooked {data.stats?.cooked} times, {data.stats?.planned} planned meals.</p>
		<div class="row">
			<a class="btn sm" href="/api/export" download><Icon name="download" size={16} /> Export everything (.zip)</a>
			<a class="btn sm" href="/import"><Icon name="upload" size={16} /> Import</a>
		</div>
	</section>

	<section class="about">
		<Logo size={26} />
		<p class="small muted">Self-hosted. Your recipes stay on your server.</p>
		<form method="POST" action="/logout"><button class="btn sm ghost"><Icon name="logout" size={16} /> Sign out</button></form>
	</section>
</div>

<style>
	.pane { padding: clamp(20px, 4vw, 30px); }
	.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: end; }
	.members { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
	.members li { display: flex; align-items: center; gap: 12px; }
	.avatar { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--text); color: var(--surface); font-family: var(--serif); }
	.err { color: var(--danger); }
	.ok { padding: 12px; border-radius: 10px; background: var(--blush); }
	code { font-size: 15px; padding: 2px 6px; border-radius: 6px; background: var(--surface); }
	.about { display: grid; justify-items: center; gap: 8px; padding: 20px 0; }
	@media (max-width: 640px) { .grid2 { grid-template-columns: 1fr; } }
</style>
