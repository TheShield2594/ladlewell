<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	const r = $derived(data.report);
	const mb = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.ceil(b / 1e3)} KB`);
	const up = $derived(r.uptime > 86400 ? `${Math.floor(r.uptime / 86400)} days` : r.uptime > 3600 ? `${Math.floor(r.uptime / 3600)} hours` : `${Math.floor(r.uptime / 60)} minutes`);
</script>

<svelte:head><title>Maintenance · Settings · Ladlewell</title></svelte:head>

{#if form?.done}<p class="ok">{form.done}</p>{/if}

<section class="card pane stack">
	<h2>Storage</h2>
	<ul class="rows">
		<li><span class="grow">Database</span><span class="mono">{mb(r.dbSize)}</span><form method="POST" action="?/vacuum" use:enhance><button class="btn sm ghost">Compact</button></form></li>
		<li><span class="grow">Photos</span><span class="mono">{mb(r.imageSize)}</span></li>
		<li><span class="grow">Attachments</span><span class="mono">{mb(r.assetSize)}</span></li>
		<li><span class="grow">Files nothing uses</span><span class="mono">{r.orphanImages + r.orphanAssets}</span><form method="POST" action="?/orphans" use:enhance><button class="btn sm ghost" disabled={!(r.orphanImages + r.orphanAssets)}>Clean up</button></form></li>
		<li><span class="grow">Tags, categories and tools on no recipe</span><span class="mono">{r.unusedTerms}</span><form method="POST" action="?/terms" use:enhance><button class="btn sm ghost" disabled={!r.unusedTerms}>Clean up</button></form></li>
		<li><span class="grow">Signed-in sessions</span><span class="mono">{r.sessions}</span><form method="POST" action="?/sessions" use:enhance={({ cancel }) => { if (!confirm('Sign out every other device and person?')) cancel(); }}><button class="btn sm ghost">Sign out others</button></form></li>
	</ul>
</section>

<section class="card pane stack">
	<h2>Server</h2>
	<ul class="rows">
		<li><span class="grow">Data folder</span><span class="mono">{r.dataDir}</span></li>
		<li><span class="grow">Node.js</span><span class="mono">{r.node}</span></li>
		<li><span class="grow">Running for</span><span>{up}</span></li>
		<li><span class="grow">Contents</span><span class="small">{r.counts.recipes} recipes · {r.counts.users} people · {r.counts.meals} planned meals · {r.counts.shopping} list items · {r.counts.pantry} pantry items · {r.counts.journal} journal entries</span></li>
	</ul>
</section>

<section class="card pane stack">
	<h2>Recent imports</h2>
	<ul class="rows">
		{#each data.imports as i (i.id)}
			<li><a class="grow" href="/import/{i.id}">{i.source}</a><span class="small muted">{i.status} · {new Date(i.created_at.replace(' ', 'T') + 'Z').toLocaleString()}</span></li>
		{:else}
			<li class="muted small">None yet.</li>
		{/each}
	</ul>
</section>
