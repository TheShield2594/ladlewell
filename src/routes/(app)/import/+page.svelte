<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	let { data, form } = $props();
	let busy = $state('');
	let fileName = $state('');
	const formats = [
		['Mealie backup', 'Admin → Backups → create, then download the .zip. Brings recipes, photos, ratings, favorites, timeline, comments, meal plans, shopping lists and pantry.'],
		['Mealie recipe export', 'The .zip from Data management → Recipes → Export, or a single recipe .json.'],
		['Paprika', '.paprikarecipes export, with photos, ratings and favorites.'],
		['Tandoor', 'The recipe export .zip (a zip of zips), with photos.'],
		['Nextcloud Cookbook', 'Zip the Recipes folder. Reads each recipe.json and full.jpg.'],
		['Copy Me That', 'The export .zip (recipes.html and images), with photos, tags, ratings, starred and “I made this”.'],
		['Recipe Keeper', 'The backup .zip (recipes.html and images), with photos, courses, categories, ratings, favorites and nutrition.'],
		['Cook\'n', 'A cookbook exported as .zip (the temp_*.dsv files), or a .zip of several. Brings photos, ingredients, chapters and times.'],
		['My Recipe Box', 'The CSV export. Photos are downloaded from their original links.'],
		['Chowdown', 'Zip the site (the _recipes and images folders). Components are folded into the recipe.'],
		['Plan to Eat / CSV', 'Any CSV with Title, Ingredients and Directions columns.'],
		['schema.org JSON', 'Recipe JSON-LD, as published by most recipe sites.'],
		['Ladlewell', 'A Ladlewell export, for moving between servers.']
	];
	const busyFor = (k: string) => () => { busy = k; return async ({ update }: { update: () => Promise<void> }) => { await update(); busy = ''; }; };
</script>

<svelte:head><title>Import · Ladlewell</title></svelte:head>

{#snippet opts(prefix: string, extras: boolean)}
	<fieldset class="opts">
		<legend class="eyebrow">If a recipe is already here</legend>
		<div class="row">
			<label class="chip soft"><input type="radio" name="duplicates" value="skip" checked /> Skip it</label>
			<label class="chip soft"><input type="radio" name="duplicates" value="update" /> Update it</label>
			<label class="chip soft"><input type="radio" name="duplicates" value="copy" /> Keep both</label>
		</div>
		{#if extras}
			<legend class="eyebrow" style="margin-top:12px">Also bring over</legend>
			<div class="row">
				<label class="chip soft"><input type="checkbox" name="mealPlan" id="{prefix}-mp" checked /> Meal plans</label>
				<label class="chip soft"><input type="checkbox" name="shopping" id="{prefix}-sh" checked /> Shopping lists</label>
				<label class="chip soft"><input type="checkbox" name="pantry" id="{prefix}-pa" checked /> Pantry</label>
			</div>
		{/if}
	</fieldset>
{/snippet}

<div class="page stack" style="gap:26px;max-width:900px">
	<div class="stack" style="gap:8px">
		{#if data.welcome}<p class="eyebrow">Welcome to Ladlewell</p>{/if}
		<h1>{data.welcome ? 'Bring your recipes home' : 'Import'}</h1>
		<p class="muted">Moving from Mealie is the smoothest path: connect your server and everything comes across, photos and all. Re-running an import is safe.</p>
	</div>

	<section class="card pane stack">
		<div class="row" style="gap:12px"><span class="badge">Recommended</span><h2>From your Mealie server</h2></div>
		<p class="muted">In Mealie, open <b>Profile → API Tokens</b>, create a token and paste it here. Ladlewell only reads from Mealie; nothing there changes.</p>
		<form method="POST" action="?/mealie" use:enhance={busyFor('mealie')} class="stack">
			<div class="grid2">
				<label class="field"><span>Mealie address</span><input class="input" name="url" type="url" placeholder="https://mealie.home.lan" value={form?.url ?? ''} required /></label>
				<label class="field"><span>API token</span><input class="input" name="token" type="password" autocomplete="off" placeholder="eyJhbGciOi…" required /></label>
			</div>
			{@render opts('api', true)}
			{#if form?.mealieError}<p class="err" role="alert">{form.mealieError}</p>{/if}
			<button class="btn solid" style="justify-self:start" disabled={busy === 'mealie'}>{busy === 'mealie' ? 'Connecting…' : 'Connect & import'}</button>
		</form>
	</section>

	<section class="card pane stack">
		<h2>From a file</h2>
		<p class="muted">Drop in a backup or export. Ladlewell works out which app it came from.</p>
		<form method="POST" action="?/file" enctype="multipart/form-data" use:enhance={busyFor('file')} class="stack">
			<label class="drop">
				<Icon name="upload" size={28} />
				<span class="serif">{fileName || 'Choose a file or drop it here'}</span>
				<span class="small muted">.zip · .json · .paprikarecipes · .csv</span>
				<input type="file" name="file" accept=".zip,.json,.paprikarecipes,.paprikarecipe,.csv,.html,.htm" required onchange={(e) => (fileName = e.currentTarget.files?.[0]?.name ?? '')} />
			</label>
			{@render opts('file', true)}
			{#if form?.fileError}<p class="err" role="alert">{form.fileError}</p>{/if}
			<button class="btn solid" style="justify-self:start" disabled={busy === 'file'}>{busy === 'file' ? 'Reading…' : 'Import file'}</button>
		</form>
		<details>
			<summary class="small">What can I import?</summary>
			<dl class="formats">{#each formats as [k, v]}<dt class="serif">{k}</dt><dd class="small muted">{v}</dd>{/each}</dl>
		</details>
	</section>

	{#if data.recent.length}
		<section class="stack" style="gap:10px">
			<h2>Recent imports</h2>
			<ul class="recent">
				{#each data.recent as i (i.id)}
					<li><a href="/import/{i.id}">
						<span class="serif">{data.labels[i.source] ?? i.source}</span>
						<span class="small muted">{new Date(i.createdAt + 'Z').toLocaleString()} · {i.status === 'running' ? 'running…' : i.summary ? `${i.summary.created} new, ${i.summary.updated} updated` : i.status}</span>
					</a></li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.pane { padding: clamp(20px, 4vw, 34px); }
	.badge { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; padding: 4px 9px; border-radius: 999px; background: var(--text); color: var(--surface); }
	.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
	.opts { border: 0; padding: 0; margin: 0; display: grid; gap: 8px; }
	.opts .chip { cursor: pointer; }
	.opts input { accent-color: var(--ink); }
	.err { color: var(--danger); }
	.drop { position: relative; display: grid; justify-items: center; gap: 6px; padding: 34px 20px; border: 1.5px dashed var(--line-strong); border-radius: 18px; text-align: center; cursor: pointer; }
	.drop:hover { background: var(--blush); }
	.drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
	.formats { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 12px 0 0; }
	.formats dd { margin: 0; }
	.recent { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
	.recent a { display: flex; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line); text-decoration: none; flex-wrap: wrap; }
	@media (max-width: 640px) { .grid2 { grid-template-columns: 1fr; } }
</style>
