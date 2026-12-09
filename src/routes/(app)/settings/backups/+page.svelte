<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	let { data, form } = $props();
	const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.ceil(b / 1e3)} KB`);
	let busy = $state(false);
</script>

<svelte:head><title>Backups · Settings · Ladlewell</title></svelte:head>

{#if data.pending || form?.staged}
	<div class="ok stack" style="gap:10px">
		<b>A restore is ready.</b>
		<span>It replaces everything (recipes, people, plans, photos) the next time Ladlewell starts. A backup of the current state was made first.</span>
		<form method="POST" action="?/restart" use:enhance><button class="btn sm solid">Restart now</button></form>
		{#if form?.restarting}<span class="small">Restarting… reload in a few seconds. (Without Docker’s restart policy, start Ladlewell again yourself.)</span>{/if}
	</div>
{/if}

<section class="card pane stack">
	<div class="spread">
		<h2>Backups</h2>
		<form method="POST" action="?/now" use:enhance={() => { busy = true; return async ({ update }) => { await update(); busy = false; }; }}>
			<button class="btn sm solid" disabled={busy}>{busy ? 'Backing up…' : 'Back up now'}</button>
		</form>
	</div>
	<p class="muted">A full backup holds the database and every photo and attachment. Download them now and then to keep a copy off this server.</p>
	{#if data.backups.length}
		<ul class="rows">
			{#each data.backups as b (b.name)}
				<li>
					<span class="grow"><span class="serif">{new Date(b.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span><br /><span class="small muted">{size(b.size)}</span></span>
					<a class="btn sm" href="/settings/backups/{b.name}" download><Icon name="download" size={16} /> Download</a>
					<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm('Delete this backup?')) cancel(); }}><input type="hidden" name="name" value={b.name} /><button class="icon-btn" aria-label="Delete backup"><Icon name="trash" size={16} /></button></form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="small muted">No backups yet.</p>
	{/if}
</section>

<section class="card pane stack">
	<h2>Schedule</h2>
	<form method="POST" action="?/schedule" use:enhance class="row">
		<label class="row">Every <input class="input" style="width:80px" type="number" name="every" min="0" value={data.site.backupEveryHours} /> hours</label>
		<label class="row">keep the last <input class="input" style="width:80px" type="number" name="keep" min="1" value={data.site.backupKeep} /></label>
		<button class="btn sm">Save</button>
		{#if form?.scheduled}<span class="small muted">Saved.</span>{/if}
	</form>
	<p class="small muted">0 hours turns scheduled backups off.</p>
</section>

<section class="card pane stack">
	<h2>Restore</h2>
	<p class="muted">Upload a Ladlewell backup zip to replace everything on this server with it. To bring recipes in without replacing anything, use <a href="/import">Import</a>.</p>
	<form method="POST" action="?/restore" enctype="multipart/form-data" use:enhance={({ cancel }) => { if (!confirm('Replace everything on this server with this backup?')) cancel(); }} class="row">
		<input class="input" style="flex:1" type="file" name="file" accept=".zip" required />
		<button class="btn sm danger">Restore</button>
	</form>
	{#if form?.restoreError}<p class="err small">{form.restoreError}</p>{/if}
</section>
