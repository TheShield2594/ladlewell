<script lang="ts">
	import type { CookbookFilter } from '$lib/server/cookbooks';
	import { t } from '$lib/i18n';
	type Term = { name: string; slug: string; count: number };
	let { name = '', description = '', filter = {}, terms, action = '', submit }: {
		name?: string; description?: string; filter?: CookbookFilter; terms: { categories: Term[]; tags: Term[]; tools: Term[] }; action?: string; submit?: string;
	} = $props();
	const groups = ['categories', 'tags', 'tools'] as const;
	const groupLabel = (k: (typeof groups)[number]) => ({ categories: t('Categories'), tags: t('Tags'), tools: t('Tools') })[k];
</script>

<form method="POST" {action} class="card pane stack">
	<div class="grid2">
		<label class="field"><span>{t('Name')}</span><input class="input" name="name" value={name} required placeholder={t('Weeknight dinners')} /></label>
		<label class="field"><span>{t('Description')}</span><input class="input" name="description" value={description} placeholder={t('Optional')} /></label>
	</div>
	<p class="small muted">{t('A cookbook is a saved shelf: it shows every recipe that matches, including ones you add later.')}</p>
	{#each groups as key}
		{#if terms[key].length}
			<fieldset class="stack" style="gap:8px">
				<legend class="eyebrow">{groupLabel(key)}</legend>
				<div class="row" style="gap:6px">
					{#each terms[key] as term}
						<label class="pick"><input type="checkbox" name={key} value={term.slug} checked={filter[key]?.includes(term.slug)} /><span class="chip soft">{term.name} <span class="muted">{term.count}</span></span></label>
					{/each}
				</div>
			</fieldset>
		{/if}
	{/each}
	<div class="row">
		<label class="row small"><input type="checkbox" name="requireAll" checked={filter.requireAll} /> {t('Must match everything picked (otherwise any)')}</label>
		<label class="row small"><input type="checkbox" name="favorites" checked={filter.favorites} /> {t('Only my favorites')}</label>
	</div>
	<div class="grid2">
		<label class="field"><span>{t('Ready in at most (minutes)')}</span><input class="input" type="number" min="0" name="maxMinutes" value={filter.maxMinutes ?? ''} /></label>
		<label class="field"><span>{t('Words to search for')}</span><input class="input" name="q" value={filter.q ?? ''} placeholder={t('e.g. chicken')} /></label>
	</div>
	<button class="btn solid" style="justify-self:start">{submit ?? t('Save')}</button>
</form>

<style>
	fieldset { border: 0; padding: 0; margin: 0; }
	.pick input { position: absolute; opacity: 0; pointer-events: none; }
	.pick .chip { cursor: pointer; }
	.pick input:checked + .chip { background: var(--text); color: var(--surface); border-color: var(--text); }
	.pick input:checked + .chip .muted { color: inherit; opacity: 0.7; }
	.pick input:focus-visible + .chip { outline: 2px solid var(--ember); outline-offset: 2px; }
</style>
