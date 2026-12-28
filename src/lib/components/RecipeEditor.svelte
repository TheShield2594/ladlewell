<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { beforeNavigate } from '$app/navigation';
	import { untrack } from 'svelte';
	import { stayed } from '$lib/leave';
	import type { RecipeDraft } from '$lib/types';
	import { ingredientsToText, relink, stepsToText, textToIngredients, textToSteps } from '$lib/editor';
	import Plate from './Plate.svelte';
	import Icon from './Icon.svelte';
	import { t } from '$lib/i18n';
	import { MAX_EXTRAS, MAX_EXTRA_KEY, MAX_EXTRA_VALUE, extraKey } from '$lib/extras';

	interface Props {
		recipe: RecipeDraft;
		action?: string;
		image?: string | null;
		imageUrl?: string | null;
		cancelHref?: string;
		error?: string;
		/** When the recipe being edited was last saved, so a save can tell that someone else got there first. */
		updatedAt?: string | null;
		/** Someone did: when their version was saved. Saving again replaces it. */
		conflict?: string | null;
		/** The recipe isn't kept anywhere yet, though nothing was typed here: a draft from a photo, say. */
		unsaved?: boolean;
		/** Whether anything was changed here. */
		edited?: boolean;
	}
	let { recipe, image = null, imageUrl = null, cancelHref = '/', error = '', action = '', updatedAt = null, conflict = null, unsaved = false, edited = $bindable(false) }: Props = $props();
	const openedAt = untrack(() => updatedAt);

	let d = $state(structuredClone($state.snapshot(recipe)) as RecipeDraft);
	let ingText = $state(ingredientsToText(recipe.ingredients ?? []));
	let stepText = $state(stepsToText(recipe.steps ?? []));
	let notesText = $state((recipe.notes ?? []).map((n) => (n.title ? `## ${n.title}\n` : '') + n.text).join('\n\n'));
	let tags = $state((recipe.tags ?? []).join(', '));
	let categories = $state((recipe.categories ?? []).join(', '));
	let tools = $state((recipe.tools ?? []).join(', '));
	let preview = $state<string | null>(imageUrl ?? image);
	let saving = $state(false);
	let extras = $state(Object.entries(recipe.extras ?? {}).map(([key, value]) => ({ key, value })));
	let showMore = $state(!!(recipe.nutrition || recipe.tools?.length || recipe.notes?.length || extras.length));
	const nut = $state({ ...(recipe.nutrition ?? {}) } as Record<string, string>);

	// Two fields with the same name would keep only one: say so instead of saving.
	const dupes = $derived.by(() => {
		const seen = new Set<string>();
		const out = new Set<string>();
		for (const x of extras) {
			const k = extraKey(x.key).toLowerCase();
			if (!k) continue;
			if (seen.has(k)) out.add(k);
			seen.add(k);
		}
		return out;
	});
	const extrasError = $derived(dupes.size ? t('Two extras are called “{name}”. Rename or remove one.', { name: extras.find((x) => dupes.has(extraKey(x.key).toLowerCase()))!.key.trim() }) : '');
	const parsed = $derived(textToIngredients(ingText, recipe.ingredients));
	const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
	const payload = $derived(
		JSON.stringify({
			...d,
			ingredients: parsed,
			steps: relink(textToSteps(stepText, recipe.steps), recipe.steps ?? [], recipe.ingredients ?? [], parsed),
			notes: notesText.split(/\n\s*\n/).map((b) => {
				const m = b.trim().match(/^##\s*(.+)\n([\s\S]*)$/);
				return m ? { title: m[1].trim(), text: m[2].trim() } : { title: '', text: b.trim() };
			}).filter((n) => n.text || n.title),
			tags: split(tags),
			categories: split(categories),
			tools: split(tools),
			nutrition: Object.fromEntries(Object.entries(nut).filter(([, v]) => v?.trim())),
			extras: extras.filter((x) => x.key.trim()).map((x) => [x.key, x.value])
		})
	);

	function pickImage(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (f) { preview = URL.createObjectURL(f); picked = true; }
	}

	let picked = $state(false);
	const opened = untrack(() => payload);
	$effect(() => { edited = picked || payload !== opened; });
	/** Saved, or told to go: nothing is left to ask about. */
	let leaving = false;
	beforeNavigate((nav) => {
		if (leaving || !(unsaved || picked || payload !== opened)) return;
		// Closing or reloading the page: the browser asks, in its own words.
		if (nav.willUnload) return nav.cancel();
		if (confirm(t('Leave without saving? What you typed will be lost.'))) leaving = true;
		else {
			stayed.add(nav);
			nav.cancel();
		}
	});
	const NUT = $derived([['calories', t('Calories')], ['protein', t('Protein')], ['fat', t('Fat')], ['carbohydrate', t('Carbs')], ['sugar', t('Sugar')], ['fiber', t('Fibre')], ['sodium', t('Sodium')]]);
</script>

<form method="POST" {action} enctype="multipart/form-data" class="editor" use:enhance={() => { saving = true; return async ({ result, update }) => { if (result.type === 'redirect') leaving = true; await update({ reset: false }); saving = false; }; }}>
	<input type="hidden" name="recipe" value={payload} />
	{#if conflict ?? openedAt}<input type="hidden" name="updatedAt" value={conflict ?? openedAt} />{/if}
	{#if imageUrl}<input type="hidden" name="imageUrl" value={imageUrl} />{/if}

	<div class="top">
		<label class="photo" title={t('Change photo')}>
			<Plate src={preview} />
			<span class="overlay"><Icon name="image" /> {t('Photo')}</span>
			<input type="file" name="image" accept="image/*" onchange={pickImage} class="visually-hidden" />
		</label>
		<div class="stack" style="flex:1">
			<label class="field"><span>{t('Name')}</span><input class="input title" bind:value={d.name} required placeholder={t('Filet mignon sous vide')} /></label>
			<label class="field"><span>{t('Description')}</span><textarea class="textarea" bind:value={d.description} rows="3" placeholder={t('What makes it good?')}></textarea></label>
		</div>
	</div>

	<div class="grid4">
		<label class="field"><span>{t('Prep (min)')}</span><input class="input" type="number" inputmode="numeric" min="0" bind:value={d.prepMinutes} /></label>
		<label class="field"><span>{t('Cook (min)')}</span><input class="input" type="number" inputmode="numeric" min="0" bind:value={d.cookMinutes} /></label>
		<label class="field"><span>{t('Total (min)')}</span><input class="input" type="number" inputmode="numeric" min="0" bind:value={d.totalMinutes} placeholder={String((d.prepMinutes ?? 0) + (d.cookMinutes ?? 0) || '')} /></label>
		<label class="field"><span>{t('Servings')}</span><input class="input" type="number" inputmode="decimal" min="0" step="0.5" bind:value={d.servings} /></label>
		<label class="field"><span>{t('Yield (optional)')}</span><input class="input" bind:value={d.yieldText} placeholder={t('12 cookies')} /></label>
		<label class="field"><span>{t('Temperature')}</span><input class="input" bind:value={d.cookTemp} placeholder="54°C" /></label>
	</div>

	<div class="cols">
		<section class="col">
			<div class="head"><h2>{t('Ingredients')}</h2><span class="muted small">{t('One per line · “## Sauce” starts a section · [[Recipe]] links one')}</span></div>
			<textarea class="textarea mono" aria-label={t('Ingredients')} bind:value={ingText} rows="14" placeholder={t('1 beef filet mignon\nsalt, to taste\n2 cloves garlic, crushed\n\n## For the sauce\n200 ml cream')}></textarea>
			{#if parsed.length}
				<details class="check">
					<summary class="small muted">{t('How Ladlewell reads these ({n}/{total} with amounts)', { n: parsed.filter((p) => p.food && p.quantity).length, total: parsed.length })}</summary>
					<ul>{#each parsed as p}<li class="small"><b>{p.quantity ?? ''} {p.unit ?? ''}</b> {p.food ?? p.note}{#if p.food && p.note}<span class="muted">, {p.note}</span>{/if}{#if p.refName}<span class="muted"> {t('→ recipe “{name}”', { name: p.refName })}</span>{/if}</li>{/each}</ul>
				</details>
			{/if}
		</section>
		<section class="col">
			<div class="head"><h2>{t('Method')}</h2><span class="muted small">{t('Blank line between steps')}</span></div>
			<textarea class="textarea" aria-label={t('Method')} bind:value={stepText} rows="14" placeholder={t('Season the steak and seal it in a bag.\n\nCook in the water bath at 54°C for 1 hour 30 minutes.\n\nSear in a smoking-hot pan, 45 seconds a side.')}></textarea>
			<span class="muted small">{t('Times like “simmer for 20 minutes” become timers in cook mode.')}</span>
		</section>
	</div>

	<div class="grid3">
		<label class="field"><span>{t('Categories')}</span><input class="input" bind:value={categories} placeholder={t('Dinner, Beef')} /></label>
		<label class="field"><span>{t('Tags')}</span><input class="input" bind:value={tags} placeholder={t('sous vide, date night')} /></label>
		<label class="field"><span>{t('Source URL')}</span><input class="input" type="url" bind:value={d.sourceUrl} placeholder="https://" /></label>
	</div>

	<button type="button" class="btn ghost sm more" aria-expanded={showMore} onclick={() => (showMore = !showMore)}><Icon name={showMore ? 'minus' : 'plus'} size={16} /> {showMore ? t('Fewer details') : t('Notes, tools, nutrition & extras')}</button>
	{#if showMore}
		<div class="cols">
			<label class="field"><span>{t('Notes')}</span><textarea class="textarea" bind:value={notesText} rows="5" placeholder={t('Make-ahead tips, swaps…')}></textarea></label>
			<div class="stack">
				<label class="field"><span>{t('Tools')}</span><input class="input" bind:value={tools} placeholder={t('Immersion circulator, cast-iron pan')} /></label>
				<div class="grid4 nut">{#each NUT as [k, label]}<label class="field"><span>{label}</span><input class="input" bind:value={nut[k]} /></label>{/each}</div>
			</div>
		</div>
		<section class="stack" style="gap:8px">
			<div class="spread"><h2>{t('Extras')}</h2><span class="muted small">{t('Your own fields, like “Wine pairing” or “Freezes well”')}</span></div>
			{#each extras as x, i}
				<div class="row extra">
					<input class="input key" bind:value={x.key} placeholder={t('Field')} aria-label={t('Field name')} maxlength={MAX_EXTRA_KEY} aria-invalid={dupes.has(extraKey(x.key).toLowerCase())} />
					<input class="input" bind:value={x.value} maxlength={MAX_EXTRA_VALUE} placeholder={t('Value')} aria-label={t('Value of {field}', { field: x.key || t('Field') })} />
					<button type="button" class="icon-btn" onclick={() => (extras = extras.filter((_, j) => j !== i))} aria-label={t('Remove {field}', { field: x.key || t('Field') })}><Icon name="x" size={16} /></button>
				</div>
			{/each}
			{#if extras.length < MAX_EXTRAS}<button type="button" class="btn sm ghost" style="justify-self:start" onclick={() => (extras = [...extras, { key: '', value: '' }])}><Icon name="plus" size={16} /> {t('Add a field')}</button>{/if}
		</section>
	{/if}

	<div class="savebar">
		{#if error}<p class="err" role="alert">{error}{#if conflict}{' '}<a href={cancelHref} target="_blank">{t('Open their version')}</a>{/if}</p>{/if}
		{#if extrasError}<p class="err" role="alert">{extrasError}</p>{/if}
		<a class="btn" href={cancelHref}>{t('Cancel')}</a>
		<button class="btn solid caps" disabled={saving || !!extrasError}>{saving ? t('Saving…') : conflict ? t('Save anyway') : t('Save recipe')}</button>
	</div>
</form>

<style>
	.editor { display: grid; gap: 26px; }
	.top { display: flex; gap: 28px; align-items: center; }
	.photo { width: 170px; flex: none; position: relative; cursor: pointer; border-radius: 50%; }
	.overlay { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 4px; border-radius: 50%; color: #fff; background: rgba(20, 12, 8, 0.45); opacity: 0; transition: opacity 0.2s; font-size: 13px; }
	.photo:hover .overlay, .photo:focus-within .overlay { opacity: 1; }
	.photo:focus-within { outline: 2px solid var(--focus); outline-offset: 3px; }
	.title { font-family: var(--serif); font-size: 22px; }
	.grid4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; }
	.grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
	/* Both columns share row tracks (subgrid), so the textareas start at the same height even when one hint wraps. */
	.cols { display: grid; grid-template-columns: 1fr 1.3fr; gap: 8px 24px; align-items: start; }
	.col { display: grid; grid-row: span 3; grid-template-rows: subgrid; gap: 8px; align-content: start; }
	.head { display: grid; gap: 2px; }
	.mono { font-family: var(--serif); font-size: 15px; line-height: 1.7; }
	.check ul { margin: 8px 0 0; padding-left: 18px; columns: 2; }
	.more { justify-self: start; }
	.extra { flex-wrap: nowrap; }
	.extra .input { flex: 2; min-width: 0; }
	.extra .key { flex: 1; }
	/* What went wrong is said beside the button: under the form it would be off the screen. */
	.savebar .err { flex: 1 1 100%; margin: 0; }
	.savebar { position: sticky; bottom: 12px; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; padding: 12px; border-radius: 16px; background: color-mix(in srgb, var(--surface) 88%, transparent); backdrop-filter: blur(10px); box-shadow: var(--shadow); z-index: 5; }
	.err { color: var(--danger); }
	@media (max-width: 800px) {
		.top { flex-direction: column; align-items: stretch; }
		.photo { width: 150px; align-self: center; }
		.cols { grid-template-columns: 1fr; row-gap: 24px; }
		.col { grid-row: auto; grid-template-rows: none; }
		/* No hover to reveal it on a phone, so what the plate does is always readable. */
		.overlay { inset: auto auto 0 50%; transform: translateX(-50%); display: flex; align-items: center; padding: 6px 12px; border-radius: 999px; opacity: 1; background: rgba(20, 12, 8, 0.72); }
		.title { font-size: 20px !important; }
		.check ul { columns: 1; }
	}
	/* The tab bar steps aside for this (see the app layout), and Save stays under the thumb. */
	@media (max-width: 900px) {
		.savebar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; padding: 10px var(--gutter) calc(var(--safe-b) + 10px); border-radius: 20px 20px 0 0; }
		.savebar .btn.solid { flex: 1; }
	}
</style>
