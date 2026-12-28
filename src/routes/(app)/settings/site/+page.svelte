<script lang="ts">
	import { deserialize } from '$app/forms';
	import { enhance } from '$lib/enhance.svelte';
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import { t } from '$lib/i18n';
	let { data, form: raw } = $props();
	const form = $derived(raw as { saved?: boolean; actionsSaved?: boolean; actionsError?: string; smtpSaved?: boolean; brandSaved?: boolean; brandError?: string; smtpTest?: string; smtpError?: string } | null);
	import { invalidateAll } from '$app/navigation';

	// The logo is turned into home-screen icons right here in the browser (iOS needs PNGs, not SVG),
	// so the server never has to resize images.
	let logoFile = $state<File | null>(null);
	let preview = $state<string | null>(null);
	let background = $state(data.brand.background);
	let padding = $state(14);
	let busy = $state(false);
	let iconPreview = $state<string | null>(null);
	let brandForm = $state<HTMLFormElement>();

	async function loadImage(file: File) {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.decoding = 'async';
		img.src = url;
		await img.decode();
		// SVGs without a width/height have no natural size; give them one.
		if (!img.naturalWidth) (img.width = 512), (img.height = 512);
		return img;
	}

	async function render(img: HTMLImageElement, size: number, pad: number) {
		const c = document.createElement('canvas');
		c.width = c.height = size;
		const g = c.getContext('2d')!;
		g.fillStyle = background;
		g.fillRect(0, 0, size, size);
		const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
		const box = size * (1 - (2 * pad) / 100);
		const k = Math.min(box / w, box / h);
		g.imageSmoothingQuality = 'high';
		g.drawImage(img, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
		return new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
	}

	async function refreshPreview() {
		if (!logoFile) return;
		const img = await loadImage(logoFile);
		const b = await render(img, 180, padding);
		if (iconPreview) URL.revokeObjectURL(iconPreview);
		iconPreview = URL.createObjectURL(b);
	}

	function pickLogo(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
		logoFile = f;
		if (preview) URL.revokeObjectURL(preview);
		preview = f ? URL.createObjectURL(f) : null;
		refreshPreview();
	}

	async function uploadBrand(e: SubmitEvent) {
		e.preventDefault();
		if (!logoFile) return;
		busy = true;
		try {
			const img = await loadImage(logoFile);
			const fd = new FormData();
			fd.set('logo', logoFile);
			fd.set('background', background);
			fd.set('apple-touch-icon.png', await render(img, 180, padding), 'apple-touch-icon.png');
			fd.set('icon-192.png', await render(img, 192, padding), 'icon-192.png');
			fd.set('icon-512.png', await render(img, 512, padding), 'icon-512.png');
			// Android masks to a circle: keep the logo inside the middle 80%.
			fd.set('maskable-512.png', await render(img, 512, Math.max(padding, 10) + 10), 'maskable-512.png');
			const res = await fetch('?/brand', { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
			const out = deserialize(await res.text());
			brandMessage = out.type === 'success' ? t('Saved. On iPhone, remove and re-add the home-screen icon to see the new one.') : out.type === 'failure' ? String(out.data?.brandError ?? t('Couldn’t save the logo.')) : t('Couldn’t save the logo.');
			if (out.type === 'success') {
				logoFile = null;
				brandForm?.reset();
				await invalidateAll();
			}
		} finally {
			busy = false;
		}
	}
	let brandMessage = $state('');

	let rows = $state(data.actions.length ? data.actions.map((a) => ({ ...a })) : [{ label: '', url: '', type: 'link' as 'link' | 'post' }]);
</script>

<svelte:head><title>{t('Site')} · {t('Settings')} · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>{t('Site')}</h2>
	<form method="POST" action="?/site" use:enhance class="stack">
		<label class="field"><span>{t('Name shown in the browser tab and on sign-in')}</span><input class="input" name="name" value={data.site.name} maxlength="60" /></label>
		<label class="row"><input type="checkbox" name="allowSignup" checked={data.site.allowSignup} /> {t('Let anyone with the address create an account')}</label>
		<p class="small muted">{t('Leave this off and use invite links from Household instead, unless Ladlewell is only reachable on your home network.')}</p>
		<label class="row"><input type="checkbox" name="publicExplore" checked={data.site.publicExplore} /> {t('Public explore pages: anyone can browse recipes marked public, and public cookbooks, without signing in')}</label>
		<p class="small muted">{t('Only recipes with the Public setting on and cookbooks marked public show up, at {url}. Nothing else is shown: no meal plans, lists, ratings or names.', { url: `${page.url.origin}/explore` })}</p>
		<fieldset class="stack lockout">
			<legend class="small">{t('Sign-in lockout')}</legend>
			<div class="row small">
				<label class="row">{t('Lock an account after')} <input class="input num" type="number" name="lockoutAttempts" min="0" max="100" value={data.site.lockoutAttempts} /> {t('wrong passwords in a row,')}</label>
				<label class="row">{t('for')} <input class="input num" type="number" name="lockoutMinutes" min="1" max="10080" value={data.site.lockoutMinutes} /> {t('minutes')}</label>
			</div>
			<p class="small muted">{t('0 turns the lockout off. It doesn’t apply to signing in with OIDC. Admins can unlock an account early in Household.')}</p>
		</fieldset>
		<label class="field currency"><span>{t('Currency for food prices')}</span><input class="input" name="currency" value={data.site.currency} maxlength="3" pattern={'[A-Za-z]{3}'} placeholder="USD" /></label>
		<p class="small muted">{t('A three-letter code like USD, EUR or GBP. Recipes show an estimated cost once foods have prices (Organize → Foods).')}</p>
		<div class="row"><button class="btn sm solid">{t('Save')}</button>{#if form?.saved}<span class="small muted" role="status">{t('Saved.')}</span>{/if}</div>
	</form>
</section>

<section class="card pane stack">
	<h2>{t('Logo')}</h2>
	<p class="muted">{t('Shown in the sidebar, on sign-in, as the browser tab icon, and as the app icon when someone adds Ladlewell to their iPhone or Android home screen. A square SVG or PNG works best.')}</p>
	<div class="brand-row">
		<div class="stack" style="gap:6px;align-items:center">
			<span class="small muted">{t('Now')}</span>
			<img class="appicon" src={data.icons.apple} alt={t('Current home-screen icon')} width="90" height="90" />
		</div>
		{#if iconPreview}
			<div class="stack" style="gap:6px;align-items:center">
				<span class="small muted">{t('New')}</span>
				<img class="appicon" src={iconPreview} alt={t('New home-screen icon')} width="90" height="90" />
			</div>
		{/if}
		<form bind:this={brandForm} class="stack grow" onsubmit={uploadBrand}>
			<input class="input" type="file" name="logo" aria-label={t('Logo')} accept="image/svg+xml,image/png,image/jpeg,image/webp" onchange={pickLogo} />
			<div class="row">
				<label class="row small">{t('Icon background')} <input type="color" bind:value={background} oninput={refreshPreview} /></label>
				<label class="row small">{t('Padding')} <input type="range" min="0" max="30" bind:value={padding} oninput={refreshPreview} /></label>
			</div>
			<div class="row">
				<button class="btn sm solid" disabled={!logoFile || busy}>{busy ? t('Saving…') : t('Use this logo')}</button>
			</div>
			{#if brandMessage}<p class="small muted" role="status">{brandMessage}</p>{/if}
		</form>
		{#if data.brand.logo}
			<form method="POST" action="?/clearBrand" use:enhance={() => async ({ result, update }) => { if (result.type === 'success') { brandMessage = t('Back to the ladle.'); iconPreview = null; } await update(); }}>
				<button class="btn sm ghost">{t('Use the built-in ladle')}</button>
			</form>
		{/if}
	</div>
</section>

<section class="card pane stack">
	<h2>{t('Sign-in providers')}</h2>
	<p class="muted">{t('Single sign-on is set with environment variables, using the same names as Mealie')} (<code class="mono">OIDC_*</code> {t('and')} <code class="mono">LDAP_*</code>). {t('See the README.')}</p>
	<ul class="rows small">
		<li>
			<b class="grow">OpenID Connect</b>
			{#if data.sso.oidc}
				<span>{[
					t('On: “Sign in with {name}”', { name: data.sso.oidc.name }),
					data.sso.oidc.autoRedirect && t('opens automatically'),
					!data.sso.oidc.signup && t('existing accounts only'),
					data.sso.oidc.adminGroup && t('admins: {group}', { group: data.sso.oidc.adminGroup }),
					data.sso.oidc.userGroup && t('users: {group}', { group: data.sso.oidc.userGroup })
				].filter(Boolean).join(', ')}</span>
			{:else}<span class="muted">{t('Off')}</span>{/if}
		</li>
		{#if data.sso.oidc}<li><span class="grow muted">{t('Redirect URI to give your provider')}</span><code class="mono">{page.url.origin}/auth/oidc/callback</code></li>{/if}
		<li>
			<b class="grow">LDAP</b>
			{#if data.sso.ldap}<span>{t('On: {url}, {baseDn}', { url: data.sso.ldap.url, baseDn: data.sso.ldap.baseDn })}{data.sso.ldap.admin ? ', ' + t('admin filter set') : ''}</span>{:else}<span class="muted">{t('Off')}</span>{/if}
		</li>
	</ul>
</section>

<section class="card pane stack">
	<h2>{t('Email')}</h2>
	<p class="muted">{t('Used for “Forgot password” and emailed invites. Any SMTP provider works (Fastmail, Gmail app passwords, Postmark, a home relay…).')}</p>
	{#if data.smtpFromEnv}
		<p class="small">{t('Set by the')} <code class="mono">SMTP_*</code> {t('environment variables on this server; they win over anything saved here.')}</p>
	{/if}
	<form method="POST" action="?/smtp" use:enhance={() => ({ update }) => update({ reset: false })} class="stack">
		<div class="row">
			<label class="field" style="flex:3;min-width:200px"><span>{t('Server')}</span><input class="input" name="host" value={data.smtp.host} placeholder="smtp.example.com" /></label>
			<label class="field" style="flex:1;min-width:90px"><span>{t('Port')}</span><input class="input" name="port" type="number" value={data.smtp.port} placeholder="587" /></label>
			<label class="field" style="flex:2;min-width:150px"><span>{t('Security')}</span>
				<select class="select" name="security">
					<option value="starttls" selected={data.smtp.security === 'starttls'}>STARTTLS (587)</option>
					<option value="tls" selected={data.smtp.security === 'tls'}>TLS (465)</option>
					<option value="none" selected={data.smtp.security === 'none'}>{t('None (local relay)')}</option>
				</select>
			</label>
		</div>
		<div class="row">
			<label class="field" style="flex:1;min-width:180px"><span>{t('User name')}</span><input class="input" name="user" value={data.smtp.user} autocomplete="off" /></label>
			<label class="field" style="flex:1;min-width:180px"><span>{t('Password')}</span><input class="input" name="password" type="password" autocomplete="new-password" placeholder={data.smtp.hasPassword ? t('Saved; leave blank to keep') : ''} /></label>
		</div>
		{#if data.smtp.hasPassword}<label class="row small"><input type="checkbox" name="clearPassword" /> {t('Forget the saved password')}</label>{/if}
		<label class="field"><span>{t('Sender')}</span><input class="input" name="from" value={data.smtp.from} placeholder="Ladlewell <recipes@example.com>" /></label>
		<div class="row"><button class="btn sm solid">{t('Save email settings')}</button>{#if form?.smtpSaved}<span class="small muted" role="status">{t('Saved.')}</span>{/if}</div>
	</form>
	<form method="POST" action="?/testMail" use:enhance class="row">
		<input class="input" style="flex:1;min-width:200px" name="to" type="email" aria-label={t('Send test email')} placeholder={t('Send a test to {email}', { email: data.user?.email })} />
		<button class="btn sm">{t('Send test email')}</button>
	</form>
	{#if form?.smtpTest}<p class="ok small" role="status">{form.smtpTest}</p>{/if}
	{#if form?.smtpError}<p class="err small" role="alert">{form.smtpError}</p>{/if}
</section>

<section class="card pane stack">
	<h2>{t('Recipe actions')}</h2>
	<p class="muted">{t('Custom links in every recipe’s ⋯ menu, like Mealie’s recipe actions. Use')} <code class="mono">{'{name}'}</code>, <code class="mono">{'{slug}'}</code>, <code class="mono">{'{id}'}</code> {t('or')} <code class="mono">{'{url}'}</code> {t('(the source page).')} {t('A “Send the recipe” action POSTs the whole recipe as JSON to the address instead of opening it.')}</p>
	<form method="POST" action="?/recipeActions" use:enhance={() => ({ update }) => update({ reset: false })} class="stack">
		{#each rows as row, i}
			<div class="row action">
				<input class="input" name="label" aria-label={t('Label, e.g. Find on YouTube')} placeholder={t('Label, e.g. Find on YouTube')} bind:value={row.label} />
				<select class="select" name="type" bind:value={row.type} aria-label={t('What it does')}>
					<option value="link">{t('Open the link')}</option>
					<option value="post">{t('Send the recipe')}</option>
				</select>
				<input class="input" name="url" aria-label="URL" placeholder={'https://www.youtube.com/results?search_query={name}'} bind:value={row.url} />
				<button type="button" class="icon-btn" aria-label={t('Remove')} onclick={() => (rows = rows.filter((_, j) => j !== i))}><Icon name="x" size={16} /></button>
			</div>
		{/each}
		<div class="row">
			<button type="button" class="btn sm ghost" onclick={() => (rows = [...rows, { label: '', url: '', type: 'link' }])}><Icon name="plus" size={16} /> {t('Add a link')}</button>
			<button class="btn sm solid">{t('Save actions')}</button>
			{#if form?.actionsSaved}<span class="small muted" role="status">{t('Saved.')}</span>{/if}
			{#if form?.actionsError}<span class="small err" role="alert">{form.actionsError}</span>{/if}
		</div>
	</form>
</section>

<style>
	.brand-row { display: flex; gap: 18px; align-items: flex-start; flex-wrap: wrap; }
	.appicon { border-radius: 22%; box-shadow: var(--shadow); background: var(--blush); }
	.lockout .row { gap: 8px; }
	.lockout { border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; gap: 8px; }
	.num { width: 80px; }
	.action { display: grid; grid-template-columns: 1fr auto 2fr auto; }
	@media (max-width: 640px) {
		.action { grid-template-columns: minmax(0, 1fr) auto; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
		.action > :nth-child(-n + 2) { grid-column: 1 / -1; }
	}
	.currency .input { max-width: 120px; text-transform: uppercase; }
</style>
