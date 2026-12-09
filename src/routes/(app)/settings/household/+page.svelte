<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	let { data, form: raw } = $props();
	type F = { resetToken?: string; resetFor?: string; resetMailed?: string; inviteToken?: string; invitedTo?: string; mailError?: string; memberError?: string; householdError?: string; added?: { email: string; temp: string } };
	const form = $derived(raw as F | null);
	const link = (path: string) => `${page.url.origin}${path}`;
	const copy = (s: string) => navigator.clipboard?.writeText(s);
	const multi = $derived(data.households.length > 1);
	const hname = (id: string) => data.households.find((h) => h.id === id)?.name ?? id;
</script>

{#snippet pick(selected = 'home')}
	{#if multi}<select class="select sm" name="household" aria-label="Household">{#each data.households as h (h.id)}<option value={h.id} selected={h.id === selected}>{h.name}</option>{/each}</select>{/if}
{/snippet}

<svelte:head><title>Household · Settings · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>Members</h2>
	<ul class="rows">
		{#each data.members as m (m.id)}
			<li>
				<span class="avatar">{m.name[0]}</span>
				<span class="grow"><span class="serif">{m.name}</span>{#if m.is_admin}<span class="chip soft tiny">admin</span>{/if}<br /><span class="small muted">{m.email}{#if m.auth_provider} · signs in with {m.auth_provider.toUpperCase()}{/if}{#if multi} · {hname(m.household_id)}{/if}</span></span>
				{#if multi}
					<form method="POST" action="?/moveMember" use:enhance class="row" style="gap:4px">
						<input type="hidden" name="id" value={m.id} />{@render pick(m.household_id)}<button class="btn sm ghost">Move</button>
					</form>
				{/if}
				<form method="POST" action="?/reset" use:enhance><input type="hidden" name="id" value={m.id} /><button class="btn sm ghost" title="Make a password reset link">Reset link</button>{#if data.mail && !m.auth_provider}<button class="btn sm ghost" name="email" value="1" title="Email them a reset link">Email reset</button>{/if}</form>
				<form method="POST" action="?/role" use:enhance>
					<input type="hidden" name="id" value={m.id} /><input type="hidden" name="admin" value={m.is_admin ? '0' : '1'} />
					<button class="btn sm ghost">{m.is_admin ? 'Make member' : 'Make admin'}</button>
				</form>
				{#if m.id !== data.user?.id}
					<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm(`Remove ${m.name}? Their ratings and favorites go too; recipes stay.`)) cancel(); }}>
						<input type="hidden" name="id" value={m.id} /><button class="icon-btn" aria-label="Remove {m.name}"><Icon name="trash" size={16} /></button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
	{#if form?.resetToken}
		<div class="ok stack" style="gap:6px">
			<span>{form.resetMailed ? `Emailed to ${form.resetMailed}. You can also send this link yourself; it works once, for 48 hours.` : `Send this to ${form.resetFor}. It works once, for 48 hours.`}</span>
			<code class="mono">{link(`/reset/${form.resetToken}`)}</code>
			<button class="btn sm" style="justify-self:start" onclick={() => copy(link(`/reset/${form.resetToken}`))}><Icon name="link" size={16} /> Copy</button>
		</div>
	{/if}
	{#if form?.mailError}<p class="err small">Couldn’t send the email: {form.mailError}</p>{/if}
	{#if form?.memberError}<p class="err small">{form.memberError}</p>{/if}
</section>

<section class="card pane stack">
	<h2>Invite links</h2>
	<p class="muted">Share a link; people pick their own name and password. Links last a week.</p>
	<form method="POST" action="?/invite" use:enhance class="row">
		<label class="row small">Can be used <input class="input" style="width:72px" type="number" name="uses" min="1" max="50" value="1" /> time(s)</label>
		<label class="row small"><input type="checkbox" name="admin" /> Join as admin</label>
		{@render pick()}
		{#if data.mail}<input class="input" style="flex:1;min-width:200px" name="to" type="email" placeholder="Email it to… (optional)" />{/if}
		<button class="btn sm solid"><Icon name="link" size={16} /> Make invite link</button>
	</form>
	{#if form?.inviteToken}
		<div class="ok stack" style="gap:6px">
			{#if form.invitedTo}<span>Emailed to {form.invitedTo}.</span>{/if}
			<code class="mono">{link(`/register/${form.inviteToken}`)}</code>
			<button class="btn sm" style="justify-self:start" onclick={() => copy(link(`/register/${form.inviteToken}`))}><Icon name="link" size={16} /> Copy</button>
		</div>
	{/if}
	{#if data.invites.length}
		<ul class="rows">
			{#each data.invites as i (i.token)}
				<li>
					<span class="grow mono small">/register/{i.token.slice(0, 8)}…</span>
					<span class="small muted">{i.uses_left} use{i.uses_left === 1 ? '' : 's'} left{i.is_admin ? ' · admin' : ''}{multi ? ` · ${hname(i.household_id)}` : ''} · until {new Date(i.expires_at).toLocaleDateString()}</span>
					<form method="POST" action="?/revokeInvite" use:enhance><input type="hidden" name="token" value={i.token} /><button class="icon-btn" aria-label="Cancel invite"><Icon name="x" size={16} /></button></form>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<section class="card pane stack">
	<h2>Add someone directly</h2>
	<form method="POST" action="?/add" use:enhance class="row">
		<input class="input" style="flex:1;min-width:150px" name="name" placeholder="Name" />
		<input class="input" style="flex:2;min-width:200px" name="email" type="email" placeholder="Email" required />
		<label class="row small"><input type="checkbox" name="admin" /> Admin</label>
		{@render pick()}
		<button class="btn sm">Add</button>
	</form>
	{#if form?.added}<p class="ok">Account made for <b>{form.added.email}</b>. Temporary password: <code class="mono">{form.added.temp}</code>. Ask them to change it in Settings.</p>{/if}
</section>

<section class="card pane stack">
	<h2>Households</h2>
	<p class="muted">Recipes, cookbooks and foods are shared by everyone on this server. Each household keeps its own meal plan, shopping lists, pantry, meal rules and webhooks.</p>
	<ul class="rows">
		{#each data.households as h (h.id)}
			<li>
				<form method="POST" action="?/renameHousehold" use:enhance class="row grow" style="gap:6px">
					<input type="hidden" name="id" value={h.id} />
					<input class="input" style="flex:1;min-width:140px" name="name" value={h.name} aria-label="Household name" />
					<button class="btn sm ghost">Rename</button>
				</form>
				<span class="small muted">{h.members} member{h.members === 1 ? '' : 's'} · {h.meals} planned · {h.lists} list{h.lists === 1 ? '' : 's'}</span>
				{#if h.id !== 'home'}
					<form method="POST" action="?/deleteHousehold" use:enhance={({ cancel }) => { if (!confirm(`Delete ${h.name}? Its meal plan, lists and pantry go too.`)) cancel(); }}>
						<input type="hidden" name="id" value={h.id} /><button class="icon-btn" aria-label="Delete {h.name}"><Icon name="trash" size={16} /></button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
	<form method="POST" action="?/addHousehold" use:enhance class="row">
		<input class="input" style="flex:1;min-width:180px" name="name" placeholder="New household name" />
		<button class="btn sm"><Icon name="plus" size={16} /> Add household</button>
	</form>
	{#if form?.householdError}<p class="err small">{form.householdError}</p>{/if}
</section>

<style>
	.avatar { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--text); color: var(--surface); font-family: var(--serif); flex: none; }
	.tiny { height: 22px; font-size: 12px; padding: 0 8px; margin-left: 8px; }
	@media (max-width: 640px) { .rows li { flex-wrap: wrap; } }
</style>
