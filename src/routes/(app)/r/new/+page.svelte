<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import RecipeEditor from '$lib/components/RecipeEditor.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import type { RecipeDraft } from '$lib/types';
	import { MAX_PDF_BYTES } from '$lib/limits';
	import { t } from '$lib/i18n';

	let { data, form: rawForm } = $props();
	const form = $derived(rawForm as { tab?: string; url?: string; dupe?: string; error?: string; draft?: RecipeDraft; prompt?: string } | null);
	let tab = $state(data.tab);
	$effect(() => { if (form?.tab) tab = form.tab; });
	let busy = $state(false);
	const blank: RecipeDraft = { name: '', description: '', ingredients: [], steps: [], tags: [], categories: [] };
	const draft = $derived((form && 'draft' in form ? form.draft : null) ?? blank);
	const tabs = $derived([
		{ id: 'link', label: t('From a link'), icon: 'link' },
		{ id: 'text', label: t('Paste'), icon: 'book' },
		{ id: 'manual', label: t('Write it'), icon: 'edit' },
		{ id: 'bulk', label: t('Many links'), icon: 'list' },
		{ id: 'photo', label: t('From a photo'), icon: 'image' },
		{ id: 'ask', label: t('Ask AI'), icon: 'sparkle' }
	]);
	/** The arrow keys move between the tabs, as in any row of tabs. */
	function tabKey(e: KeyboardEvent, n: number) {
		const to = ({ ArrowRight: n + 1, ArrowDown: n + 1, ArrowLeft: n - 1, ArrowUp: n - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
		if (to === undefined) return;
		e.preventDefault();
		tab = tabs[(to + tabs.length) % tabs.length].id;
		document.getElementById(`tab-${tab}`)?.focus();
	}
	let linkForm = $state<HTMLFormElement>();
	// A link shared from another app (or the bookmarklet) is imported without another tap.
	onMount(() => { if (data.go && !form) linkForm?.requestSubmit(); });
	const busyEnhance = () => { busy = true; return async ({ update }: { update: () => Promise<void> }) => { await update(); busy = false; }; };
</script>

<svelte:head><title>{t('New recipe')} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:24px">
	<div class="stack" style="gap:6px">
		<h1>{t('New recipe')}</h1>
		<p class="muted">{t('Bring a whole library over from')} <a href="/import">{t('Mealie, Paprika, Tandoor and more')}</a>.</p>
	</div>
	<div class="seg" role="tablist" aria-label={t('New recipe')}>
		{#each tabs as tb, n}
			<button role="tab" id="tab-{tb.id}" aria-controls="how" aria-selected={tab === tb.id} tabindex={tab === tb.id ? 0 : -1} onkeydown={(e) => tabKey(e, n)} class:on={tab === tb.id} onclick={() => (tab = tb.id)}><Icon name={tb.icon} size={16} /> {tb.label}</button>
		{/each}
	</div>

	<div id="how" role="tabpanel" aria-labelledby="tab-{tab}">
	{#if tab === 'link'}
		<form method="POST" action="?/url" use:enhance={busyEnhance} class="card pane stack" bind:this={linkForm}>
			<h2>{t('Import from a website')}</h2>
			<p class="muted">{t('Paste a recipe link. Ladlewell reads the recipe card, skips the life story, and keeps the photo.')}</p>
			<p class="small muted">{data.ai ? t('Cooking videos work too (YouTube, TikTok, Instagram): the recipe comes from the description, the recipe page it links to, or AI reading the video’s words (on YouTube, its captions too).') : t('Cooking videos work too (YouTube, TikTok, Instagram) when the description lists the ingredients or links to the recipe.')}</p>
			<div class="row" style="flex-wrap:nowrap">
				<input class="input" name="url" type="url" required placeholder="https://example.com/best-ever-lasagne" enterkeyhint="go" autocapitalize="none" value={form?.url ?? data.url} aria-label={t('Recipe URL')} />
				<button class="btn solid" disabled={busy}>{busy ? t('Reading…') : t('Import')}</button>
			</div>
			{#if form?.dupe}
				<p class="err" role="alert">{t('You already have this one.')} <a href="/r/{form.dupe}">{t('Open it')}</a> {t('or')}
					<button class="linkish" name="force" value="1">{t('import again')}</button>.</p>
			{:else if form?.error && form.tab === 'link'}<p class="err" role="alert">{form.error} <a href="/r/new/debug?url={encodeURIComponent(form.url ?? '')}">{t('See what Ladlewell found')}</a></p>{/if}
		</form>
	{:else if tab === 'text'}
		<form method="POST" action="?/text" use:enhance={busyEnhance} class="card pane stack">
			<h2>{t('Paste a recipe')}</h2>
			<p class="muted">{t('From a note, an email or a PDF. A page’s HTML source or schema.org JSON works too. Ladlewell sorts it into ingredients and steps for you to check.')}</p>
			<textarea class="textarea" name="text" rows="14" aria-label={t('Paste a recipe')} placeholder={t('Grandma’s scones\nServes 8\n\nIngredients\n350g self-raising flour\n85g butter, cubed\n...\n\nMethod\n1. Heat the oven to 220°C...')}>{data.text}</textarea>
			{#if form?.error && form.tab === 'text'}<p class="err" role="alert">{form.error}</p>{/if}
			<div class="row">
				<button class="btn solid" disabled={busy}>{t('Sort it out')}</button>
				{#if data.ai}<button class="btn" name="ai" value="1" disabled={busy}><Icon name="sparkle" size={16} /> {busy ? t('Thinking…') : t('Tidy with AI')}</button>{/if}
			</div>
		</form>
		<form method="POST" action="?/pdf" enctype="multipart/form-data" use:enhance={busyEnhance} class="card pane stack" style="margin-top:16px">
			<h2>{t('Or read a PDF')}</h2>
			<p class="muted">{t('One recipe, up to 12 pages. You check everything before saving.')}</p>
			<input class="input" type="file" name="pdf" aria-label={t('Or read a PDF')} accept="application/pdf,.pdf" required
				onchange={(e) => { const el = e.currentTarget; el.setCustomValidity((el.files?.[0]?.size ?? 0) > MAX_PDF_BYTES ? t('That PDF is too long to be one recipe.') : ''); el.reportValidity(); }} />
			<div class="row">
				<button class="btn solid" disabled={busy}>{busy ? t('Reading…') : t('Read it')}</button>
				{#if data.ai}<button class="btn" name="ai" value="1" disabled={busy}><Icon name="sparkle" size={16} /> {t('Tidy with AI')}</button>{/if}
			</div>
		</form>
	{:else if tab === 'bulk'}
		<form method="POST" action="?/bulk" use:enhance={busyEnhance} class="card pane stack">
			<h2>{t('Import many links')}</h2>
			<p class="muted">{t('One link per line. They’re imported in the background; you can keep cooking.')}</p>
			<textarea class="textarea" name="urls" rows="10" aria-label={t('Import many links')} placeholder={'https://…\nhttps://…'}></textarea>
			{#if form?.error && form.tab === 'bulk'}<p class="err" role="alert">{form.error}</p>{/if}
			<button class="btn solid" style="justify-self:start" disabled={busy}>{t('Import all')}</button>
		</form>
	{:else if tab === 'photo' || tab === 'ask'}
		{#if !data.ai}
			<div class="card pane stack">
				<h2>{tab === 'photo' ? t('Read a recipe from a photo') : t('Ask AI for a recipe')}</h2>
				<p class="muted">{t('This needs an AI provider.')} {data.user?.isAdmin ? t('Add one in') : t('Ask an admin to add one in')} <a href="/settings/ai">{t('Settings → AI')}</a>: {t('OpenAI, OpenRouter, or a local Ollama.')}</p>
			</div>
		{:else if tab === 'photo'}
			<form method="POST" action="?/photo" enctype="multipart/form-data" use:enhance={busyEnhance} class="card pane stack">
				<h2>{t('Read a recipe from a photo')}</h2>
				<p class="muted">{t('A cookbook page, a handwritten card, a screenshot. Add up to six photos if it runs over several pages. You check everything before saving.')}</p>
				<input class="input" type="file" name="photos" aria-label={t('Read a recipe from a photo')} accept="image/*" multiple required />
				{#if form?.error && form.tab === 'photo'}<p class="err" role="alert">{form.error}</p>{/if}
				<button class="btn solid" style="justify-self:start" disabled={busy}>{busy ? t('Reading…') : t('Read it')}</button>
			</form>
		{:else}
			<form method="POST" action="?/ask" use:enhance={busyEnhance} class="card pane stack">
				<h2>{t('Ask AI for a recipe')}</h2>
				<p class="muted">{t('Describe what you fancy. You can edit it before saving; it’s tagged')} <i>ai</i> {t('so you can tell it apart.')}</p>
				<textarea class="textarea" name="prompt" rows="4" aria-label={t('Ask AI for a recipe')} placeholder={t('A quick weeknight dal with spinach, serves 4, no coconut')}>{form?.prompt ?? ''}</textarea>
				{#if form?.error && form.tab === 'ask'}<p class="err" role="alert">{form.error}</p>{/if}
				<button class="btn solid" style="justify-self:start" disabled={busy}>{busy ? t('Writing…') : t('Write it')}</button>
			</form>
		{/if}
	{:else}
		{#key draft}
			<div class="manual"><RecipeEditor action="?/save" recipe={draft} error={form?.error && form.tab !== 'link' ? form.error : ''} /></div>
		{/key}
	{/if}
	</div>
</div>

<style>
	.seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: color-mix(in srgb, var(--surface) 60%, transparent); border: 1px solid var(--line); justify-self: start; flex-wrap: wrap; }
	.seg button { display: inline-flex; align-items: center; gap: 8px; border: 0; background: none; padding: 9px 14px; border-radius: 10px; cursor: pointer; font-size: 14px; color: var(--muted); }
	@media (max-width: 640px) {
		.seg { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); justify-self: stretch; }
		.seg button { flex-direction: column; justify-content: center; gap: 5px; min-height: 62px; padding: 8px 4px; font-size: 13px; line-height: 1.2; }
	}
	.seg button.on { background: var(--surface); color: var(--text); box-shadow: inset 0 0 0 1px var(--field), var(--shadow); }
	.pane { padding: clamp(20px, 4vw, 34px); max-width: 760px; }
	.err { color: var(--danger); }
	.linkish { border: 0; background: none; text-decoration: underline; cursor: pointer; color: inherit; padding: 0; }
</style>
