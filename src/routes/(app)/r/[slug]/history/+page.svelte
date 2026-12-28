<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import { ingredientText } from '$lib/format';
	import { t, locale } from '$lib/i18n';
	import type { VersionPart } from '$lib/server/recipe-history';

	let { data } = $props();
	const when = (at: string) => new Date(at.replace(' ', 'T') + 'Z').toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
	const label = (p: VersionPart) => ({
		name: t('Name'), description: t('Description'), photo: t('Photo'), details: t('Details'), ingredients: t('Ingredients'), steps: t('Steps'), notes: t('Notes'),
		nutrition: t('Nutrition'), tags: t('Tags'), categories: t('Categories'), tools: t('Tools'), extras: t('Extras')
	})[p];
</script>

<svelte:head><title>{t('Edit history')} · {data.recipe.name} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:22px;max-width:860px">
	<div class="stack" style="gap:6px">
		<h1>{t('Edit history')}</h1>
		<p class="serif name"><a href="/r/{data.recipe.slug}">{data.recipe.name}</a></p>
		{#if data.versions.length}<p class="muted">{t('The last {n} versions of this recipe are kept. Restoring one counts as an edit too, so you can go back again. Settings, ratings, the journal and attachments stay as they are.', { n: data.keep })}</p>{/if}
	</div>

	{#if data.versions.length}
		<ul class="list">
			{#each data.versions as v (v.id)}
				<li>
					<div class="item">
						<div class="thumb"><Plate src={v.image} small /></div>
						<div class="stack body">
							<span class="serif rname">{v.editedBy ? t('Before the edit by {name} on {date}', { name: v.editedBy, date: when(v.editedAt) }) : t('Before the edit on {date}', { date: when(v.editedAt) })}</span>
							<span class="small muted">{t('Different from now: {what}', { what: v.differs.map(label).join(', ') })}</span>
						</div>
						<form method="POST" action="?/restore" use:enhance>
							<input type="hidden" name="version" value={v.id} />
							<button class="btn sm"><Icon name="reset" size={15} /> {t('Restore')}</button>
						</form>
					</div>
					<details>
						<summary class="small">{t('Show this version')}</summary>
						<div class="stack old">
							<h2>{v.data.name}</h2>
							{#if v.data.description}<p>{v.data.description}</p>{/if}
							{#if v.data.ingredients.length}
								<h3>{t('Ingredients')}</h3>
								<ul>
									{#each v.data.ingredients as i, n}
										{#if i.section && i.section !== v.data.ingredients[n - 1]?.section}<li class="section">{i.section}</li>{/if}
										<li>{ingredientText(i)}</li>
									{/each}
								</ul>
							{/if}
							{#if v.data.steps.length}
								<h3>{t('Steps')}</h3>
								<ol>{#each v.data.steps as s}<li>{s.text}</li>{/each}</ol>
							{/if}
							{#if v.data.notes?.length}
								<h3>{t('Notes')}</h3>
								{#each v.data.notes as note}<p>{#if note.title}<b>{note.title}</b><br />{/if}{note.text}</p>{/each}
							{/if}
						</div>
					</details>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted empty">{t('No earlier versions yet. Each time this recipe is edited, the version before the edit is kept here.')}</p>
	{/if}
</div>

<style>
	.name { font-size: 19px; }
	.list { list-style: none; margin: 0; padding: 0; }
	.list > li { padding: 14px 0; }
	.list > li + li { border-top: 1px dotted var(--line-strong); }
	.item { display: flex; gap: 12px; align-items: center; }
	.thumb { width: 52px; flex: none; }
	.body { flex: 1; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
	.rname { font-size: 17px; }
	details { margin: 4px 0 0 64px; }
	summary { width: fit-content; padding: 8px 0; cursor: pointer; }
	.old { gap: 10px; padding: 6px 0 10px; font-family: var(--serif); overflow-wrap: anywhere; }
	.old h2 { font-size: 22px; }
	.old h3 { font-size: 17px; }
	.old p { white-space: pre-line; }
	.old ul { list-style: none; padding: 0; margin: 0; }
	.old ol { padding-left: 22px; margin: 0; }
	.old li { padding: 3px 0; white-space: pre-line; }
	.section { font-weight: 700; }
	.empty { text-align: center; padding: 30px; }
	@media (max-width: 640px) { details { margin-left: 0; } .item { flex-wrap: wrap; } .item form { margin-left: 64px; } .body { flex-basis: calc(100% - 64px); } }
</style>
