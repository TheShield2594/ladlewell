<script lang="ts">
	import Avatar from '$lib/components/Avatar.svelte';
	import { enhance } from '$lib/enhance.svelte';
	import { page } from '$app/state';
	import { copyText as copy } from '$lib/plain-http';
	import Icon from '$lib/components/Icon.svelte';
	import RecipeSwitches from '$lib/components/RecipeSwitches.svelte';
	import { t, tn, locale } from '$lib/i18n';
	let { data, form: raw } = $props();
	type F = { permissionsSaved?: string; unlocked?: string; resetToken?: string; resetFor?: string; resetMailed?: string; inviteToken?: string; invitedTo?: string; mailError?: string; memberError?: string; householdError?: string; preferencesSaved?: string; added?: { email: string; temp: string } };
	const form = $derived(raw as F | null);
	const link = (path: string) => `${page.url.origin}${path}`;
	const multi = $derived(data.admin && data.households.length > 1);
	const PERMS = $derived([
		{ key: 'invite', label: t('Invite people'), hint: t('Make invite links to this household') },
		{ key: 'manageHousehold', label: t('Manage household'), hint: t('Change members’ permissions, recipe defaults and invite links in this household') },
		{ key: 'organize', label: t('Organize'), hint: t('Rename, merge and delete categories, tags and tools') },
		{ key: 'manage', label: t('Manage data'), hint: t('Edit foods, units and aisles in Organize') }
	] as const);
	/** Monday first; 2024-01-01 was one. The number is the day as dates count it, 0 for Sunday. */
	const WEEKDAYS = $derived(Array.from({ length: 7 }, (_, i) => [(i + 1) % 7, new Date(2024, 0, 1 + i, 12).toLocaleDateString(locale(), { weekday: 'long' })] as const));
	let openPerms = $state<string | null>(null);
	const hname = (id: string) => data.households.find((h) => h.id === id)?.name ?? id;
</script>

{#snippet pick(selected = 'home')}
	{#if multi}<select class="select sm" name="household" aria-label={t('Household')}>{#each data.households as h (h.id)}<option value={h.id} selected={h.id === selected}>{h.name}</option>{/each}</select>{/if}
{/snippet}

<svelte:head><title>{t('Household')} · {t('Settings')} · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>{t('Members')}</h2>
	<ul class="rows">
		{#each data.members as m (m.id)}
			<li>
				<Avatar name={m.name} image={m.avatar} size={36} />
				<span class="grow"><span class="serif">{m.name}</span>{#if m.is_admin}<span class="chip soft tiny">{t('admin')}</span>{/if}{#if m.two_factor}<span class="chip soft tiny" title={t('Signs in with a code from an authenticator app too')}>{t('2-step')}</span>{/if}{#if m.locked_until}<span class="chip soft tiny locked" title={t('Locked after too many wrong passwords, until {time}', { time: new Date(m.locked_until).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }) })}>{t('locked')}</span>{/if}<br /><span class="small muted">{m.email}{#if m.username}{' · '}@{m.username}{/if}{#if m.auth_provider} · {t('signs in with {provider}', { provider: m.auth_provider.toUpperCase() })}{/if}{#if multi} · {hname(m.household_id)}{/if}</span></span>
				{#if m.username}<a class="btn sm ghost" href="/?favorites={encodeURIComponent(m.username)}" title={t('Recipes {name} marked as favorites, with their ratings', { name: m.name })}><Icon name="heart" size={16} /> {t('Favorites')}</a>{/if}
				{#if m.locked_until && m.editable}
					<form method="POST" action="?/unlock" use:enhance><input type="hidden" name="id" value={m.id} /><button class="btn sm">{t('Unlock')}</button></form>
				{/if}
				{#if m.two_factor && m.editable && m.id !== data.user?.id}
					<form method="POST" action="?/twoFactorOff" use:enhance={({ cancel }) => { if (!confirm(t('Turn off two-step sign-in for {name}? Do this only if they lost their phone and recovery codes.', { name: m.name }))) cancel(); }}>
						<input type="hidden" name="id" value={m.id} /><button class="btn sm ghost">{t('Turn off 2-step')}</button>
					</form>
				{/if}
				{#if m.editable && !m.is_admin}<button class="btn sm ghost" aria-expanded={openPerms === m.id} onclick={() => (openPerms = openPerms === m.id ? null : m.id)}>{t('Permissions')}</button>{/if}
				{#if multi}
					<form method="POST" action="?/moveMember" use:enhance class="row" style="gap:4px">
						<input type="hidden" name="id" value={m.id} />{@render pick(m.household_id)}<button class="btn sm ghost">{t('Move')}</button>
					</form>
				{/if}
				{#if data.admin}
				<form method="POST" action="?/reset" use:enhance><input type="hidden" name="id" value={m.id} /><button class="btn sm ghost" title={t('Make a password reset link')}>{t('Reset link')}</button>{#if data.mail && !m.auth_provider}<button class="btn sm ghost" name="email" value="1" title={t('Email them a reset link')}>{t('Email reset')}</button>{/if}</form>
				<form method="POST" action="?/role" use:enhance>
					<input type="hidden" name="id" value={m.id} /><input type="hidden" name="admin" value={m.is_admin ? '0' : '1'} />
					<button class="btn sm ghost">{m.is_admin ? t('Make member') : t('Make admin')}</button>
				</form>
				{#if m.id !== data.user?.id}
					<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm(t('Remove {name}? Their ratings and favorites go too; recipes stay.', { name: m.name }))) cancel(); }}>
						<input type="hidden" name="id" value={m.id} /><button class="icon-btn" aria-label={t('Remove {name}', { name: m.name })}><Icon name="trash" size={16} /></button>
					</form>
				{/if}
				{/if}
			</li>
			{#if openPerms === m.id}
				<li class="perms">
					<form method="POST" action="?/permissions" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack" style="gap:6px">
						<input type="hidden" name="id" value={m.id} />
						{#each PERMS as p (p.key)}
							{@const mine = !!data.user?.can[p.key]}
							<label class="row small perm" title={mine ? undefined : t('Only someone with this permission can change it.')}><input type="checkbox" name={p.key} checked={m.can[p.key]} disabled={!mine} /> <span><b>{p.label}</b> <span class="muted">{p.hint}</span></span></label>
						{/each}
						<div class="row"><button class="btn sm">{t('Save')}</button>{#if form?.permissionsSaved === m.id}<span class="muted small" role="status">{t('Saved.')}</span>{/if}</div>
					</form>
				</li>
			{/if}
		{/each}
	</ul>
	{#if form?.resetToken}
		<div class="ok stack" role="status" style="gap:6px">
			<span>{form.resetMailed ? t('Emailed to {email}. You can also send this link yourself; it works once, for 48 hours.', { email: form.resetMailed }) : t('Send this to {name}. It works once, for 48 hours.', { name: form.resetFor })}</span>
			<code class="mono">{link(`/reset/${form.resetToken}`)}</code>
			<button class="btn sm" style="justify-self:start" onclick={() => copy(link(`/reset/${form.resetToken}`))}><Icon name="link" size={16} /> {t('Copy link')}</button>
		</div>
	{/if}
	{#if form?.mailError}<p class="err small" role="alert">{t('Couldn’t send the email: {error}', { error: form.mailError })}</p>{/if}
	{#if form?.memberError}<p class="err small" role="alert">{form.memberError}</p>{/if}
</section>

{#if data.user?.can.invite || data.user?.can.manageHousehold}
<section class="card pane stack">
	<h2>{t('Invite links')}</h2>
	<p class="muted">{t('Share a link; people pick their own name and password. Links last a week.')}</p>
	<form method="POST" action="?/invite" use:enhance class="row">
		<label class="row small">{t('Can be used')} <input class="input" style="width:72px" type="number" name="uses" min="1" max="50" value="1" /> {t('time(s)')}</label>
		{#if data.admin}<label class="row small"><input type="checkbox" name="admin" /> {t('Join as admin')}</label>{/if}
		{@render pick()}
		{#if data.mail}<input class="input" style="flex:1;min-width:200px" name="to" type="email" aria-label={t('Email it to… (optional)')} placeholder={t('Email it to… (optional)')} />{/if}
		<button class="btn sm solid"><Icon name="link" size={16} /> {t('Make invite link')}</button>
	</form>
	{#if form?.inviteToken}
		<div class="ok stack" role="status" style="gap:6px">
			{#if form.invitedTo}<span>{t('Emailed to {email}.', { email: form.invitedTo })}</span>{/if}
			<code class="mono">{link(`/register/${form.inviteToken}`)}</code>
			<button class="btn sm" style="justify-self:start" onclick={() => copy(link(`/register/${form.inviteToken}`))}><Icon name="link" size={16} /> {t('Copy link')}</button>
		</div>
	{/if}
	{#if data.invites.length}
		<ul class="rows">
			{#each data.invites as i (i.token)}
				<li>
					<span class="grow mono small">/register/{i.token.slice(0, 8)}…</span>
					<span class="small muted">{tn('{n} use left', '{n} uses left', i.uses_left)}{i.is_admin ? ` · ${t('admin')}` : ''}{multi ? ` · ${hname(i.household_id)}` : ''} · {t('until {date}', { date: new Date(i.expires_at).toLocaleDateString(locale()) })}</span>
					<form method="POST" action="?/revokeInvite" use:enhance><input type="hidden" name="token" value={i.token} /><button class="icon-btn" aria-label={t('Cancel invite')}><Icon name="x" size={16} /></button></form>
				</li>
			{/each}
		</ul>
	{/if}
</section>
{/if}

{#if data.admin}
<section class="card pane stack">
	<h2>{t('Add someone directly')}</h2>
	<form method="POST" action="?/add" use:enhance class="row">
		<label class="field" style="flex:1;min-width:150px"><span>{t('Name')}</span><input class="input" name="name" /></label>
		<label class="field" style="flex:2;min-width:200px"><span>{t('Email')}</span><input class="input" name="email" type="email" required /></label>
		<label class="field" style="flex:1;min-width:160px"><span>{t('User name (optional)')}</span><input class="input" name="username" autocapitalize="none" spellcheck="false" maxlength="40" /></label>
		<label class="row small"><input type="checkbox" name="admin" /> {t('Admin')}</label>
		{@render pick()}
		<button class="btn sm">{t('Add')}</button>
	</form>
	{#if form?.added}<p class="ok" role="status">{t('Account made for')} <b>{form.added.email}</b>. {t('Temporary password:')} <code class="mono">{form.added.temp}</code>. {t('Ask them to change it in Settings.')}</p>{/if}
</section>

<section class="card pane stack">
	<h2>{t('Households')}</h2>
	<p class="muted">{t('Recipes, cookbooks and foods are shared by everyone on this server. Each household keeps its own meal plan, shopping lists, pantry, meal rules and webhooks.')}</p>
	<ul class="rows">
		{#each data.households as h (h.id)}
			<li>
				<form method="POST" action="?/renameHousehold" use:enhance class="row grow" style="gap:6px">
					<input type="hidden" name="id" value={h.id} />
					<input class="input" style="flex:1;min-width:140px" name="name" value={h.name} aria-label={t('Household name')} />
					<button class="btn sm ghost">{t('Rename')}</button>
				</form>
				<span class="small muted">{tn('{n} member', '{n} members', h.members)} · {t('{n} planned', { n: h.meals })} · {tn('{n} list', '{n} lists', h.lists)}</span>
				{#if h.id !== 'home'}
					<form method="POST" action="?/deleteHousehold" use:enhance={({ cancel }) => { if (!confirm((data.preferences[h.id]?.separateLibrary ? t('Delete {name}? Its meal plan, lists, pantry and its separate recipe library go too.', { name: h.name }) : t('Delete {name}? Its meal plan, lists and pantry go too.', { name: h.name })))) cancel(); }}>
						<input type="hidden" name="id" value={h.id} /><button class="icon-btn" aria-label={t('Delete {name}', { name: h.name })}><Icon name="trash" size={16} /></button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
	<form method="POST" action="?/addHousehold" use:enhance class="row">
		<input class="input" style="flex:1;min-width:180px" name="name" aria-label={t('New household name')} placeholder={t('New household name')} />
		<button class="btn sm"><Icon name="plus" size={16} /> {t('Add household')}</button>
	</form>
	{#if form?.householdError}<p class="err small" role="alert">{form.householdError}</p>{/if}
</section>
{/if}

{#if Object.keys(data.preferences).length}
<section class="card pane stack">
	<h2>{t('Recipe settings')}</h2>
	<p class="muted">{t('What new recipes start with. Each recipe can still change its own settings, and the library can change many at once.')}</p>
	{#each data.households.filter((h) => data.preferences[h.id]) as h (h.id)}
		{@const prefs = data.preferences[h.id]}
		<form method="POST" action="?/preferences" use:enhance={() => async ({ update }) => update({ reset: false })} class="stack prefs">
			<input type="hidden" name="household" value={h.id} />
			{#if multi}<h3 class="serif">{h.name}</h3>{/if}
			<RecipeSwitches values={prefs.recipeDefaults} />
			<label class="row small">{t('The meal plan’s weeks start on')}
				<select class="select" name="weekStart" style="width:auto">{#each WEEKDAYS as [n, name]}<option value={n} selected={n === prefs.weekStart}>{name}</option>{/each}</select>
			</label>
			<label class="row small lockx"><input type="checkbox" name="lockOtherHouseholds" checked={prefs.lockOtherHouseholds} /> {t('People in other households can’t edit or delete this household’s recipes')}</label>
			<label class="row small lockx">
				<input type="checkbox" name="separateLibrary" checked={prefs.separateLibrary} disabled={!data.admin} />
				<span>{t('Separate recipe library: this household sees only its own recipes and cookbooks, and other households don’t see them')}{#if !data.admin}<span class="muted"> · {t('Only an admin can change this.')}</span>{/if}</span>
			</label>
			<div class="row"><button class="btn sm">{t('Save')}</button>{#if form?.preferencesSaved === h.id}<span class="muted small" role="status">{t('Saved.')}</span>{/if}</div>
		</form>
	{/each}
</section>
{/if}

<style>
	.prefs { gap: 8px; }
	.prefs + .prefs { border-top: 1px solid var(--line); padding-top: 16px; }
	.perms { padding: 4px 0 12px 48px; }
	.perm { flex-wrap: nowrap; align-items: flex-start; }
	.perm input { margin-top: 3px; flex: none; }
	.locked { background: var(--danger); color: var(--surface); }
	.lockx { flex-wrap: nowrap; align-items: flex-start; border-top: 1px dotted var(--line-strong); padding-top: 8px; }
	.lockx input { margin-top: 3px; flex: none; }
	.tiny { height: 22px; font-size: 12px; padding: 0 8px; margin-left: 8px; }
	/* Who it is on the first line, what you can do about them underneath. */
	@media (max-width: 640px) {
		.rows li { flex-wrap: wrap; gap: 4px 12px; padding-block: 14px; }
		.rows li > .grow { flex-basis: calc(100% - 60px); overflow-wrap: anywhere; }
		.rows li > .btn.ghost, .rows li > form > .btn.ghost { padding-inline: 10px; }
		.perms { padding-left: 0; }
	}
</style>
