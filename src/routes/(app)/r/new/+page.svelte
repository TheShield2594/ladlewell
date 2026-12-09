<script lang="ts">
	import { enhance } from '$app/forms';
	import RecipeEditor from '$lib/components/RecipeEditor.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import type { RecipeDraft } from '$lib/types';

	let { data, form: rawForm } = $props();
	const form = $derived(rawForm as { tab?: string; url?: string; dupe?: string; error?: string; draft?: RecipeDraft; prompt?: string } | null);
	let tab = $state(data.tab);
	$effect(() => { if (form?.tab) tab = form.tab; });
	let busy = $state(false);
	const blank: RecipeDraft = { name: '', description: '', ingredients: [], steps: [], tags: [], categories: [] };
	const draft = $derived((form && 'draft' in form ? form.draft : null) ?? blank);
	const tabs = $derived([
		{ id: 'link', label: 'From a link', icon: 'link' },
		{ id: 'text', label: 'Paste', icon: 'book' },
		{ id: 'manual', label: 'Write it', icon: 'edit' },
		{ id: 'bulk', label: 'Many links', icon: 'list' },
		{ id: 'photo', label: 'From a photo', icon: 'image' },
		{ id: 'ask', label: 'Ask AI', icon: 'sparkle' }
	]);
	const busyEnhance = () => { busy = true; return async ({ update }: { update: () => Promise<void> }) => { await update(); busy = false; }; };
</script>

<svelte:head><title>New recipe · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:24px">
	<div class="stack" style="gap:6px">
		<h1>New recipe</h1>
		<p class="muted">Bring a whole library over from <a href="/import">Mealie, Paprika, Tandoor and more</a>.</p>
	</div>
	<div class="seg" role="tablist">
		{#each tabs as t}
			<button role="tab" aria-selected={tab === t.id} class:on={tab === t.id} onclick={() => (tab = t.id)}><Icon name={t.icon} size={16} /> {t.label}</button>
		{/each}
	</div>

	{#if tab === 'link'}
		<form method="POST" action="?/url" use:enhance={busyEnhance} class="card pane stack">
			<h2>Import from a website</h2>
			<p class="muted">Paste a recipe link. Ladlewell reads the recipe card, skips the life story, and keeps the photo.</p>
			<div class="row" style="flex-wrap:nowrap">
				<input class="input" name="url" type="url" required placeholder="https://example.com/best-ever-lasagne" value={form?.url ?? data.url} aria-label="Recipe URL" />
				<button class="btn solid" disabled={busy}>{busy ? 'Reading…' : 'Import'}</button>
			</div>
			{#if form?.dupe}
				<p class="err">You already have this one. <a href="/r/{form.dupe}">Open it</a> or
					<button class="linkish" name="force" value="1">import again</button>.</p>
			{:else if form?.error && form.tab === 'link'}<p class="err" role="alert">{form.error} <a href="/r/new/debug?url={encodeURIComponent(form.url ?? '')}">See what Ladlewell found</a></p>{/if}
		</form>
	{:else if tab === 'text'}
		<form method="POST" action="?/text" use:enhance={busyEnhance} class="card pane stack">
			<h2>Paste a recipe</h2>
			<p class="muted">From a note, an email or a PDF. A page’s HTML source or schema.org JSON works too. Ladlewell sorts it into ingredients and steps for you to check.</p>
			<textarea class="textarea" name="text" rows="14" placeholder={'Grandma’s scones\nServes 8\n\nIngredients\n350g self-raising flour\n85g butter, cubed\n...\n\nMethod\n1. Heat the oven to 220°C...'}></textarea>
			{#if form?.error && form.tab === 'text'}<p class="err">{form.error}</p>{/if}
			<div class="row">
				<button class="btn solid" disabled={busy}>Sort it out</button>
				{#if data.ai}<button class="btn" name="ai" value="1" disabled={busy}><Icon name="sparkle" size={16} /> {busy ? 'Thinking…' : 'Tidy with AI'}</button>{/if}
			</div>
		</form>
	{:else if tab === 'bulk'}
		<form method="POST" action="?/bulk" use:enhance={busyEnhance} class="card pane stack">
			<h2>Import many links</h2>
			<p class="muted">One link per line. They’re imported in the background; you can keep cooking.</p>
			<textarea class="textarea" name="urls" rows="10" placeholder={'https://…\nhttps://…'}></textarea>
			{#if form?.error && form.tab === 'bulk'}<p class="err">{form.error}</p>{/if}
			<button class="btn solid" style="justify-self:start" disabled={busy}>Import all</button>
		</form>
	{:else if tab === 'photo' || tab === 'ask'}
		{#if !data.ai}
			<div class="card pane stack">
				<h2>{tab === 'photo' ? 'Read a recipe from a photo' : 'Ask AI for a recipe'}</h2>
				<p class="muted">This needs an AI provider. {data.user?.isAdmin ? 'Add one in' : 'Ask an admin to add one in'} <a href="/settings/ai">Settings → AI</a>: OpenAI, OpenRouter, or a local Ollama.</p>
			</div>
		{:else if tab === 'photo'}
			<form method="POST" action="?/photo" enctype="multipart/form-data" use:enhance={busyEnhance} class="card pane stack">
				<h2>Read a recipe from a photo</h2>
				<p class="muted">A cookbook page, a handwritten card, a screenshot. Add up to six photos if it runs over several pages. You check everything before saving.</p>
				<input class="input" type="file" name="photos" accept="image/*" multiple required capture="environment" />
				{#if form?.error && form.tab === 'photo'}<p class="err">{form.error}</p>{/if}
				<button class="btn solid" style="justify-self:start" disabled={busy}>{busy ? 'Reading…' : 'Read it'}</button>
			</form>
		{:else}
			<form method="POST" action="?/ask" use:enhance={busyEnhance} class="card pane stack">
				<h2>Ask AI for a recipe</h2>
				<p class="muted">Describe what you fancy. You can edit it before saving; it’s tagged <i>ai</i> so you can tell it apart.</p>
				<textarea class="textarea" name="prompt" rows="4" placeholder="A quick weeknight dal with spinach, serves 4, no coconut">{form?.prompt ?? ''}</textarea>
				{#if form?.error && form.tab === 'ask'}<p class="err">{form.error}</p>{/if}
				<button class="btn solid" style="justify-self:start" disabled={busy}>{busy ? 'Writing…' : 'Write it'}</button>
			</form>
		{/if}
	{:else}
		{#key draft}
			<div class="manual"><RecipeEditor action="?/save" recipe={draft} error={form?.error && form.tab !== 'link' ? form.error : ''} /></div>
		{/key}
	{/if}
</div>

<style>
	.seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: color-mix(in srgb, var(--surface) 60%, transparent); border: 1px solid var(--line); justify-self: start; flex-wrap: wrap; }
	.seg button { display: inline-flex; align-items: center; gap: 8px; border: 0; background: none; padding: 9px 14px; border-radius: 10px; cursor: pointer; font-size: 14px; color: var(--muted); }
	.seg button.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow); }
	.pane { padding: clamp(20px, 4vw, 34px); max-width: 760px; }
	.err { color: var(--danger); }
	.linkish { border: 0; background: none; text-decoration: underline; cursor: pointer; color: inherit; padding: 0; }
</style>
