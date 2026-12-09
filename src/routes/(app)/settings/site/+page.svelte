<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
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
			brandMessage = out.type === 'success' ? 'Saved. On iPhone, remove and re-add the home-screen icon to see the new one.' : out.type === 'failure' ? String(out.data?.brandError ?? 'Couldn’t save the logo.') : 'Couldn’t save the logo.';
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
	<h2>Logo</h2>
	<p class="muted">Shown in the sidebar, on sign-in, as the browser tab icon, and as the app icon when someone adds Ladlewell to their iPhone or Android home screen. A square SVG or PNG works best.</p>
	<div class="brand-row">
		<div class="stack" style="gap:6px;align-items:center">
			<span class="small muted">Now</span>
			<img class="appicon" src={data.icons.apple} alt="Current home-screen icon" width="90" height="90" />
		</div>
		{#if iconPreview}
			<div class="stack" style="gap:6px;align-items:center">
				<span class="small muted">New</span>
				<img class="appicon" src={iconPreview} alt="New home-screen icon" width="90" height="90" />
			</div>
		{/if}
		<form bind:this={brandForm} class="stack grow" onsubmit={uploadBrand}>
			<input class="input" type="file" name="logo" accept="image/svg+xml,image/png,image/jpeg,image/webp" onchange={pickLogo} />
			<div class="row">
				<label class="row small">Icon background <input type="color" bind:value={background} oninput={refreshPreview} /></label>
				<label class="row small">Padding <input type="range" min="0" max="30" bind:value={padding} oninput={refreshPreview} /></label>
			</div>
			<div class="row">
				<button class="btn sm solid" disabled={!logoFile || busy}>{busy ? 'Saving…' : 'Use this logo'}</button>
			</div>
			{#if brandMessage}<p class="small muted">{brandMessage}</p>{/if}
		</form>
		{#if data.brand.logo}
			<form method="POST" action="?/clearBrand" use:enhance={() => async ({ update }) => { brandMessage = 'Back to the ladle.'; iconPreview = null; await update(); }}>
				<button class="btn sm ghost">Use the built-in ladle</button>
			</form>
		{/if}
	</div>
</section>

<section class="card pane stack">
	<h2>Sign-in providers</h2>
	<p class="muted">Single sign-on is set with environment variables, using the same names as Mealie (<code class="mono">OIDC_*</code> and <code class="mono">LDAP_*</code>). See the README.</p>
	<ul class="rows small">
		<li>
			<b class="grow">OpenID Connect</b>
			{#if data.sso.oidc}
				<span>On: “Sign in with {data.sso.oidc.name}”{data.sso.oidc.autoRedirect ? ', opens automatically' : ''}{data.sso.oidc.signup ? '' : ', existing accounts only'}{data.sso.oidc.adminGroup ? `, admins: ${data.sso.oidc.adminGroup}` : ''}{data.sso.oidc.userGroup ? `, users: ${data.sso.oidc.userGroup}` : ''}</span>
			{:else}<span class="muted">Off</span>{/if}
		</li>
		{#if data.sso.oidc}<li><span class="grow muted">Redirect URI to give your provider</span><code class="mono">{page.url.origin}/auth/oidc/callback</code></li>{/if}
		<li>
			<b class="grow">LDAP</b>
			{#if data.sso.ldap}<span>On: {data.sso.ldap.url}, {data.sso.ldap.baseDn}{data.sso.ldap.admin ? ', admin filter set' : ''}</span>{:else}<span class="muted">Off</span>{/if}
		</li>
	</ul>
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

<style>
	.brand-row { display: flex; gap: 18px; align-items: flex-start; flex-wrap: wrap; }
	.appicon { border-radius: 22%; box-shadow: var(--shadow); background: var(--blush); }
</style>
