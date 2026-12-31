<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { t, locale } from '$lib/i18n';
	let { data, form } = $props();
	const r = $derived(data.report);
	const mb = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.ceil(b / 1e3)} KB`);
	const jobs = $derived<Record<string, string>>({ backup: t('Backups'), restore: t('Restore'), webhooks: t('Webhooks'), sessions: t('Signed-in sessions'), trash: t('Trash'), history: t('Edit history'), ldap: 'LDAP' });
	const up = $derived(r.uptime > 86400 ? t('{n} days', { n: Math.floor(r.uptime / 86400) }) : r.uptime > 3600 ? t('{n} hours', { n: Math.floor(r.uptime / 3600) }) : t('{n} minutes', { n: Math.floor(r.uptime / 60) }));
</script>

<svelte:head><title>{t('Maintenance')} · {t('Settings')} · Ladlewell</title></svelte:head>

{#if form?.done}<p class="ok" role="status">{form.done}</p>{/if}

{#if data.failures.length}
	<section class="card pane stack">
		<h2>{t('What failed last time')}</h2>
		<ul class="rows facts">
			{#each data.failures as f (f.job)}
				<li><span class="grow">{jobs[f.job]}</span><span class="small muted">{new Date(f.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</span><span class="err small">{f.message}</span></li>
			{/each}
		</ul>
	</section>
{/if}

<section class="card pane stack">
	<h2>{t('Storage')}</h2>
	<ul class="rows">
		<li><span class="grow">{t('Database')}</span><span class="mono">{mb(r.dbSize)}</span><form method="POST" action="?/vacuum" use:enhance><button class="btn sm ghost">{t('Compact')}</button></form></li>
		<li><span class="grow">{t('Photos')}</span><span class="mono">{mb(r.imageSize)}</span></li>
		<li><span class="grow">{t('Attachments')}</span><span class="mono">{mb(r.assetSize)}</span></li>
		<li><span class="grow">{t('Files nothing uses')}</span><span class="mono">{r.orphanImages + r.orphanAssets}</span><form method="POST" action="?/orphans" use:enhance><button class="btn sm ghost" disabled={!(r.orphanImages + r.orphanAssets)}>{t('Clean up')}</button></form></li>
		<li><span class="grow">{t('Tags, categories and tools on no recipe')}</span><span class="mono">{r.unusedTerms}</span><form method="POST" action="?/terms" use:enhance><button class="btn sm ghost" disabled={!r.unusedTerms}>{t('Clean up')}</button></form></li>
		<li><span class="grow">{t('Signed-in sessions')}</span><span class="mono">{r.sessions}</span><form method="POST" action="?/sessions" use:enhance={({ cancel }) => { if (!confirm(t('Sign out every other device and person? All API tokens stop working too, yours included.'))) cancel(); }}><button class="btn sm ghost">{t('Sign out others')}</button></form></li>
	</ul>
</section>

<section class="card pane stack">
	<h2>{t('Server')}</h2>
	<ul class="rows facts">
		<li><span class="grow">{t('Data folder')}</span><span class="mono">{r.dataDir}</span></li>
		<li><span class="grow">Node.js</span><span class="mono">{r.node}</span></li>
		<li><span class="grow">{t('Running for')}</span><span>{up}</span></li>
		<li><span class="grow">{t('Contents')}</span><span class="small">{t('{recipes} recipes · {users} people · {meals} planned meals · {shopping} list items · {pantry} pantry items · {journal} journal entries', r.counts)}</span></li>
	</ul>
</section>

<section class="card pane stack">
	<h2>{t('Recent imports')}</h2>
	<ul class="rows">
		{#each data.imports as i (i.id)}
			<li><a class="grow" href="/import/{i.id}">{i.source}</a><span class="small muted">{i.status} · {new Date(i.createdAt.replace(' ', 'T') + 'Z').toLocaleString(locale())}</span></li>
		{:else}
			<li class="muted small">{t('None yet.')}</li>
		{/each}
	</ul>
</section>

<style>
	/* Long values (a path, the counts) go under their label instead of over it. */
	.facts li { flex-wrap: wrap; gap: 2px 12px; }
	.facts li > .grow { flex: 1 0 auto; }
	.facts li > :last-child { min-width: 0; overflow-wrap: anywhere; }
</style>
