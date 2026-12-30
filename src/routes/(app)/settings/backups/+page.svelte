<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { invalidateAll } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import { t, locale } from '$lib/i18n';
	let { data, form } = $props();
	const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.ceil(b / 1e3)} KB`);
	let busy = $state(false);
	/** How much of a restore's file has gone up, from 0 to 1; null when none is being sent. */
	let sent = $state<number | null>(null);
	let restoreError = $state('');
	let staged = $state(false);

	/** Sends the file as it is, without holding it in memory here or on the server, so its size doesn't matter. */
	async function restore(e: SubmitEvent) {
		e.preventDefault();
		const f = (e.currentTarget as HTMLFormElement).elements.namedItem('file') as HTMLInputElement;
		const file = f.files?.[0];
		if (!file || !confirm(t('Replace everything on this server with this backup?'))) return;
		restoreError = '';
		staged = false;
		sent = 0;
		const failed = t('That didn’t go through. Check your connection and try again; what you entered is still here.');
		try {
			const [status, answer] = await new Promise<[number, { error?: string; message?: string }]>((done, fail) => {
				const x = new XMLHttpRequest();
				x.open('PUT', '/settings/backups/restore');
				x.setRequestHeader('content-type', 'application/zip');
				x.responseType = 'json';
				x.upload.onprogress = (p) => { if (p.lengthComputable) sent = p.loaded / p.total; };
				x.onload = () => done([x.status, x.response ?? {}]);
				x.onerror = x.onabort = fail;
				x.send(file);
			});
			if (status === 200) {
				staged = true;
				f.value = '';
				await invalidateAll();
			} else restoreError = answer.error ?? answer.message ?? failed;
		} catch {
			restoreError = failed;
		} finally {
			sent = null;
		}
	}
</script>

<svelte:head><title>{t('Backups')} · {t('Settings')} · Ladlewell</title></svelte:head>

{#if data.pending || staged || form?.staged}
	<div class="ok stack" role="status" style="gap:10px">
		<b>{t('A restore is ready.')}</b>
		<span>{t('It replaces everything (recipes, people, plans, photos) the next time Ladlewell starts. A backup of the current state was made first.')} {t('Afterwards everyone signs in again, and API tokens and invite links have to be made again.')}</span>
		<form method="POST" action="?/restart" use:enhance={() => ({ update }) => { staged = false; return update(); }} class="row">
			<button class="btn sm solid">{t('Restart now')}</button>
			<button class="btn sm ghost" formaction="?/cancelRestore">{t('Cancel')}</button>
		</form>
		{#if form?.restarting}<span class="small">{t('Restarting… reload in a few seconds. (Without Docker’s restart policy, start Ladlewell again yourself.)')}</span>{/if}
	</div>
{/if}

{#if data.failed.restore}
	<div class="ok stack" role="alert" style="gap:10px">
		<span>{t('A restore couldn’t be applied, so nothing was changed: {message}', { message: data.failed.restore.message })}</span>
		<form method="POST" action="?/forgetRestore" use:enhance><button class="btn sm">{t('Dismiss')}</button></form>
	</div>
{/if}

<section class="card pane stack">
	<div class="spread">
		<h2>{t('Backups')}</h2>
		<form method="POST" action="?/now" use:enhance={() => { busy = true; return async ({ update }) => { await update(); busy = false; }; }}>
			<button class="btn sm solid" disabled={busy}>{busy ? t('Backing up…') : t('Back up now')}</button>
		</form>
	</div>
	<p class="muted">{t('A full backup holds the database and every photo and attachment. Download them now and then to keep a copy off this server.')}</p>
	{#if form?.backupError}<p class="err small" role="alert">{form.backupError}</p>
	{:else if data.failed.backup}<p class="err small" role="alert">{t('The last backup failed on {date}: {message}', { date: new Date(data.failed.backup.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }), message: data.failed.backup.message })}</p>{/if}
	{#if data.backups.length}
		<ul class="rows">
			{#each data.backups as b (b.name)}
				<li>
					<span class="grow"><span class="serif">{new Date(b.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</span><br /><span class="small muted">{size(b.size)}</span></span>
					<a class="btn sm" href="/settings/backups/{b.name}" download><Icon name="download" size={16} /> {t('Download')}</a>
					<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm(t('Delete this backup?'))) cancel(); }}><input type="hidden" name="name" value={b.name} /><button class="icon-btn" aria-label={t('Delete backup')}><Icon name="trash" size={16} /></button></form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="small muted">{t('No backups yet.')}</p>
	{/if}
</section>

<section class="card pane stack">
	<h2>{t('Schedule')}</h2>
	<form method="POST" action="?/schedule" use:enhance class="row">
		<label class="row">{t('Every')} <input class="input" style="width:80px" type="number" name="every" min="0" value={data.site.backupEveryHours} /> {t('hours')}</label>
		<label class="row">{t('keep the last')} <input class="input" style="width:80px" type="number" name="keep" min="1" value={data.site.backupKeep} /></label>
		<button class="btn sm">{t('Save')}</button>
		{#if form?.scheduled}<span class="small muted" role="status">{t('Saved.')}</span>{/if}
	</form>
	<p class="small muted">{t('0 hours turns scheduled backups off.')}</p>
</section>

<section class="card pane stack">
	<h2>{t('Restore')}</h2>
	<p class="muted">{t('Upload a Ladlewell backup zip to replace everything on this server with it. To bring recipes in without replacing anything, use')} <a href="/import">{t('Import')}</a>.</p>
	<form method="POST" action="?/restore" enctype="multipart/form-data" onsubmit={restore} class="row">
		<input class="input" style="flex:1" type="file" name="file" aria-label={t('Restore')} accept=".zip" required />
		<button class="btn sm danger" disabled={sent != null}>{t('Restore')}{#if sent != null}{' · '}{Math.round(sent * 100)}%{/if}</button>
	</form>
	{#if restoreError || form?.restoreError}<p class="err small" role="alert">{restoreError || form?.restoreError}</p>{/if}
</section>
