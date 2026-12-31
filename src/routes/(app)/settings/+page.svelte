<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import Logo from '$lib/components/Logo.svelte';
	import AvatarEditor from '$lib/components/AvatarEditor.svelte';
	import { LOCALES, t, locale } from '$lib/i18n';
	import { onMount } from 'svelte';
	import { copyText } from '$lib/plain-http';
	import { pwa, offlineStorage, clearOffline, forgetPerson } from '$lib/pwa.svelte';
	let { data, form } = $props();
	let email = $derived(data.user?.email ?? '');
	// Opens this server's import with the page you're on; /r/new imports it at once (go=1).
	const bookmarklet = $derived(`javascript:location.href='${page.url.origin}/r/new?go=1&url='+encodeURIComponent(location.href)`);
	const icalUrl = $derived(data.ical ? `${page.url.origin}/ical/${data.ical}.ics` : '');
	// What this device keeps for offline use. Only known in the browser, so it's read after the page shows.
	let stored = $state<{ bytes: number | null; persisted: boolean } | null>(null);
	let cleared = $state(false);
	let clearFailed = $state(false);
	onMount(() => { offlineStorage().then((s) => (stored = s), () => {}); });
	const size = (b: number) => new Intl.NumberFormat(locale(), { style: 'unit', unit: b < 1e6 ? 'kilobyte' : 'megabyte', maximumFractionDigits: 1 }).format(b < 1e6 ? b / 1e3 : b / 1e6);
	async function forget() {
		const ok = await clearOffline();
		cleared = ok;
		clearFailed = !ok;
		offlineStorage().then((s) => (stored = s), () => {});
	}
	const when = (s: string) => new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
</script>

<svelte:head><title>{t('Settings')} · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>{t('You')}</h2>
	{#if data.user}<AvatarEditor name={data.user.name} image={data.user.avatar} username={data.user.username || data.user.id} />{/if}
	<hr class="rule" />
	<form method="POST" action="?/profile" use:enhance class="grid2">
		<label class="field"><span>{t('Name')}</span><input class="input" name="name" autocomplete="name" value={data.user?.name} required /></label>
		<label class="field"><span>{t('Email')}</span><input class="input" name="email" type="email" autocomplete="email" bind:value={email} required /></label>
		{#if data.hasPassword && email.trim().toLowerCase() !== data.user?.email.toLowerCase()}
			<label class="field"><span>{t('Current password')}</span><input class="input" name="current" type="password" autocomplete="current-password" required /></label>
		{/if}
		<label class="field"><span>{t('User name')} <span class="muted small">{t('you can sign in with it or your email')}</span></span><input class="input" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="2" maxlength="40" value={data.user?.username} required /></label>
		<div class="row">
			<button class="btn sm">{t('Save')}</button>
			{#if form?.profileSaved}<span class="muted small" role="status">{t('Saved.')}</span>{/if}
			{#if form?.profileError}<span class="err small" role="alert">{form.profileError}</span>{/if}
		</div>
	</form>
	<hr class="rule" />
	<form method="POST" action="?/language" use:enhance={() => ({ update }) => update({ reset: false, invalidateAll: true })} class="row">
		<label class="field" style="flex:1;min-width:200px"><span>{t('Language')}</span>
			<select class="select" name="locale" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
				<option value="" selected={!data.user?.locale}>{t('Same as this browser')}</option>
				{#each LOCALES as l}<option value={l.code} selected={data.user?.locale === l.code}>{l.name}</option>{/each}
			</select>
		</label>
	</form>
	{#if data.hasPassword}
	<hr class="rule" />
	<p class="muted">{t('Changing it signs out your other devices and ends your API tokens and calendar link.')}</p>
	<form method="POST" action="?/password" use:enhance class="grid2">
		<label class="field"><span>{t('Current password')}</span><input class="input" name="current" type="password" autocomplete="current-password" required /></label>
		<label class="field"><span>{t('New password')}</span><input class="input" name="next" type="password" minlength="8" autocomplete="new-password" required /></label>
		<div class="row">
			<button class="btn sm">{t('Change password')}</button>
			{#if form?.pwSaved}<span class="muted small" role="status">{t('Changed. Other devices were signed out.')}</span>{/if}
			{#if form?.pwError}<span class="err small" role="alert">{form.pwError}</span>{/if}
		</div>
	</form>
	{/if}
</section>

{#if data.twoFactor}
	<section class="card pane stack">
		<h2>{t('Two-step sign-in')}</h2>
		{#if form?.recoveryCodes}
			<p>{t('Two-step sign-in is on. Keep these recovery codes somewhere safe: each one signs you in once if you lose your phone. They are shown only now.')}</p>
			<ol class="codes">{#each form.recoveryCodes as c (c)}<li><code>{c}</code></li>{/each}</ol>
			<div class="row"><button class="btn sm" onclick={() => copyText(form.recoveryCodes.join('\n'))}><Icon name="link" size={16} /> {t('Copy codes')}</button></div>
		{:else if form?.totpSetup}
			<p class="muted">{t('Scan this with an authenticator app (such as 2FAS, Aegis, Google Authenticator or your password manager), then type the code it shows.')}</p>
			<div class="setup">
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- an SVG the server draws -->
				<a class="qr" href={form.totpSetup.url} aria-label={t('Open in an authenticator app on this device')}>{@html form.totpSetup.qr}</a>
				<div class="stack" style="gap:8px">
					<span class="small muted">{t('Or enter this key by hand:')}</span>
					<code class="key">{form.totpSetup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
					<form method="POST" action="?/twoFactorConfirm" use:enhance class="row">
						<input type="hidden" name="secret" value={form.totpSetup.secret} />
						<input class="input code" name="code" autocomplete="one-time-code" inputmode="numeric" maxlength="7" placeholder="123456" aria-label={t('Code')} required />
						<button class="btn sm solid">{t('Turn on')}</button>
					</form>
					{#if form?.totpError}<span class="err small" role="alert">{form.totpError}</span>{/if}
				</div>
			</div>
		{:else if data.twoFactor.enabled}
			<p>{t('On. Signing in with your password also asks for a code from your authenticator app.')} <span class="muted">{t('{n} recovery codes left.', { n: data.twoFactor.codesLeft })}</span></p>
			<form method="POST" use:enhance class="row">
				<input class="input code" name="code" autocomplete="one-time-code" maxlength="12" placeholder={t('Code')} aria-label={t('Code from your app, or a recovery code')} required />
				<button class="btn sm" formaction="?/twoFactorCodes">{t('New recovery codes')}</button>
				<button class="btn sm ghost danger" formaction="?/twoFactorOff">{t('Turn off')}</button>
			</form>
			{#if form?.totpOffError}<span class="err small" role="alert">{form.totpOffError}</span>{/if}
		{:else}
			<p class="muted">{t('Ask for a code from an authenticator app as well as your password, so a leaked password isn’t enough to get in.')}</p>
			{#if form?.totpOff}<p class="small">{t('Two-step sign-in is off.')}</p>{/if}
			<form method="POST" action="?/twoFactorStart" use:enhance class="row">
				{#if data.hasPassword}<input class="input" style="max-width:240px" name="current" type="password" autocomplete="current-password" placeholder={t('Current password')} aria-label={t('Current password')} required />{/if}
				<button class="btn sm"><Icon name="settings" size={16} /> {t('Set up two-step sign-in')}</button>
			</form>
			{#if form?.totpStartError}<span class="err small" role="alert">{form.totpStartError}</span>{/if}
		{/if}
	</section>
{/if}

<section class="card pane stack">
	<h2>{t('On this device')}</h2>
	{#if pwa.installed}
		<p class="muted"><Icon name="check" size={16} /> {t('Installed as an app. It opens in its own window and keeps the recipes you’ve opened for when you’re offline.')}</p>
	{:else if pwa.canInstall}
		<p class="muted">{t('Install it as an app: it opens in its own window, starts from your home screen and keeps the recipes you’ve opened for when you’re offline.')}</p>
		<div class="row"><button class="btn sm solid" onclick={() => pwa.install()}><Icon name="phone" size={16} /> {t('Install app')}</button></div>
	{:else if pwa.ios}
		<p class="muted">{t('To install it as an app, open this page in Safari, tap Share, then Add to Home Screen.')}</p>
	{:else}
		<p class="muted">{t('To install it as an app, choose Install or Add to Home screen in your browser’s menu.')}</p>
	{/if}
	{#if stored?.bytes || clearFailed}
		<div class="row">
			<span class="muted small grow" role="status">{cleared ? t('Offline copies cleared.') : clearFailed ? t('Couldn’t clear the offline copies. Try again.') : t('Saved for offline use: {size}.', { size: size(stored?.bytes ?? 0) })}</span>
			<button class="btn sm ghost" onclick={forget} disabled={cleared}>{t('Clear offline copies')}</button>
		</div>
	{/if}
</section>

<section class="card pane stack">
	<h2>{t('Save recipes from anywhere')}</h2>
	<p class="muted">{t('On Android, add Ladlewell to your home screen and it appears in the Share menu: share a recipe page to it and it is imported.')}</p>
	<p class="muted">{t('On an iPhone or a computer, use this bookmarklet: drag the button to your bookmarks bar, or copy it and paste it as a bookmark’s address. Tap it on any recipe page.')}</p>
	<div class="row">
		<a class="btn sm" href={bookmarklet} onclick={(e) => e.preventDefault()} title={t('Drag me to your bookmarks bar')}><Icon name="plus" size={16} /> {t('Save to Ladlewell')}</a>
		<button class="btn sm ghost" onclick={() => copyText(bookmarklet)}><Icon name="link" size={16} /> {t('Copy bookmarklet')}</button>
	</div>
</section>

<section class="card pane stack">
	<h2>{t('Calendar feed')}</h2>
	<p class="muted">{t('Subscribe to your meal plan in Apple Calendar, Google Calendar or Outlook. Anyone with the link can see your plan, so keep it private.')}</p>
	{#if data.ical}
		<div class="ok copy"><code>{icalUrl}</code></div>
		<div class="row">
			<button class="btn sm" onclick={() => copyText(icalUrl)}><Icon name="link" size={16} /> {t('Copy link')}</button>
			<form method="POST" action="?/ical" use:enhance><button class="btn sm ghost">{t('New link')}</button></form>
			<form method="POST" action="?/icalOff" use:enhance><button class="btn sm ghost danger">{t('Turn off')}</button></form>
		</div>
	{:else}
		<form method="POST" action="?/ical" use:enhance><button class="btn sm"><Icon name="calendar" size={16} /> {t('Create calendar link')}</button></form>
	{/if}
</section>

<section class="card pane stack">
	<h2>{t('API tokens')}</h2>
	<p class="muted">{t('For scripts, Home Assistant and other apps. Send it as')} <code class="mono">Authorization: Bearer …</code>. {t('See the')} <a href="/api/docs">{t('API reference')}</a>.</p>
	{#if data.tokenDays}<p class="small muted">{t('Your tokens pause {n} days after your last single sign-on. Signing in that way again turns them back on.', { n: data.tokenDays })}</p>{/if}
	{#if form?.newToken}
		<div class="ok stack" role="status" style="gap:6px"><span>{t('Copy this now. You won’t see it again.')}</span><code class="mono">{form.newToken}</code></div>
	{/if}
	{#if data.tokens.length}
		<ul class="rows">
			{#each data.tokens as tok (tok.id)}
				<li>
					<span class="grow"><span class="serif">{tok.name}</span><br /><span class="small muted">{t('Made {date}', { date: when(tok.created_at) })} · {tok.last_used_at ? t('last used {date}', { date: when(tok.last_used_at) }) : t('never used')}</span></span>
					<form method="POST" action="?/revoke" use:enhance={({ cancel }) => { if (!confirm(t('Revoke “{name}”? Apps using it will stop working.', { name: tok.name }))) cancel(); }}>
						<input type="hidden" name="id" value={tok.id} /><button class="btn sm ghost danger">{t('Revoke')}</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}
	<form method="POST" action="?/token" use:enhance class="row">
		<input class="input" style="flex:1;min-width:180px" name="name" aria-label={t('What’s it for? e.g. Home Assistant')} placeholder={t('What’s it for? e.g. Home Assistant')} />
		<button class="btn sm solid">{t('Create token')}</button>
	</form>
</section>

<section class="card pane stack">
	<h2>{t('Your data')}</h2>
	<p class="muted">{t('{recipes} recipes, {photos} photos, cooked {cooked} times, {planned} planned meals.', { recipes: data.stats?.recipes, photos: data.stats?.photos, cooked: data.stats?.cooked, planned: data.stats?.planned })}</p>
	<div class="row">
		<a class="btn sm" href="/api/export" download><Icon name="download" size={16} /> {t('Export recipes (.zip)')}</a>
		<a class="btn sm" href="/import"><Icon name="upload" size={16} /> {t('Import')}</a>
		<a class="btn sm ghost" href="/organize">{t('Organize tags, foods and units')}</a>
		<a class="btn sm ghost" href="/trash"><Icon name="trash" size={16} /> {t('Trash')}</a>
	</div>
	<p class="small muted">{t('The export takes recipes with photos and attachments, journals, the meal plan, shopping lists, pantry and cookbooks to another server. Recipes in the trash, food and unit records, meal plan rules, share links and other people’s ratings stay behind; a backup keeps everything.')}</p>
</section>

<section class="about">
	<Logo size={26} />
	<p class="small muted">{t('Self-hosted. Your recipes stay on your server.')}</p>
	<form method="POST" action="/logout" onsubmit={() => { void clearOffline(); forgetPerson(); }}><button class="btn sm ghost"><Icon name="logout" size={16} /> {t('Sign out')}</button></form>
</section>

<style>
	code { font-size: 14px; padding: 2px 6px; border-radius: 6px; background: var(--surface); }
	.codes { columns: 2; margin: 0; padding-left: 22px; font-size: 15px; }
	.codes code { font-size: 15px; letter-spacing: 0.04em; }
	.setup { display: flex; flex-wrap: wrap; gap: 20px; align-items: center; }
	.qr { display: block; width: 180px; flex: none; background: white; padding: 6px; border-radius: 10px; }
	.qr :global(svg) { display: block; width: 100%; height: auto; }
	.key { font-size: 15px; letter-spacing: 0.06em; word-break: break-all; }
	.input.code { width: 150px; letter-spacing: 0.12em; }
	.about { display: grid; justify-items: center; gap: 8px; padding: 20px 0; }
</style>
