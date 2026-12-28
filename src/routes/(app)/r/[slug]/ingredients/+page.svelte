<script lang="ts">
	import { deserialize } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	import { parseIngredient } from '$lib/parse';
	import { formatQuantity, ingredientText } from '$lib/format';
	import type { Ingredient } from '$lib/types';
	import { t, tn } from '$lib/i18n';

	let { data } = $props();
	const r = data.recipe;

	type Row = { section: string | null; quantity: string; quantityWas: { text: string; value: number | null }; unit: string; food: string; note: string; subs: string; subsWas: string[]; originalText: string | null; refSlug?: string | null; refName?: string | null; share: string; shareWas: { text: string; value: number | null } };
	const toRow = (i: Ingredient): Row => ({
		section: i.section ?? null,
		quantity: i.quantity ? formatQuantity(i.quantity) : '',
		quantityWas: { text: i.quantity ? formatQuantity(i.quantity) : '', value: i.quantity || null },
		unit: i.unit ?? '',
		food: i.food ?? '',
		note: i.note ?? '',
		subs: (i.substitutes ?? []).join('; '),
		subsWas: i.substitutes ?? [],
		originalText: i.originalText ?? null,
		refSlug: i.refSlug,
		refName: i.refName,
		share: i.refShare ? formatQuantity(i.refShare) : '',
		shareWas: { text: i.refShare ? formatQuantity(i.refShare) : '', value: i.refShare ?? null }
	});
	/** What a parsed line doesn't say, and so keeps. */
	const keep = ({ subs, subsWas, refSlug, refName, share, shareWas }: Row) => ({ subs, subsWas, refSlug, refName, share, shareWas });
	let rows = $state(r.ingredients.map(toRow));

	/** Turn "1 1/2", "½" or "0.5" back into a number. */
	function qty(s: string): number | null {
		const t = s.trim();
		if (!t) return null;
		const p = parseIngredient(`${t} x`).quantity;
		return p ?? (Number(t.replace(',', '.')) || null);
	}
	/** Untouched, the amount stays exactly as it was: the box shows it rounded (0.34 reads ⅓). */
	const amountOf = (row: Row) => (row.quantity === row.quantityWas.text ? row.quantityWas.value : qty(row.quantity));
	const shareOf = (row: Row) => (row.share === row.shareWas.text ? row.shareWas.value : qty(row.share));
	const source = (row: Row) => row.originalText || ingredientText({ quantity: amountOf(row), unit: row.unit || null, food: row.food || null, note: row.note || null });
	const unparsed = (row: Row) => !row.food.trim();
	/** Untouched, the list stays as it was (an entry may itself contain a ";"). */
	const substitutesOfRow = (row: Row) =>
		row.subs === row.subsWas.join('; ') ? row.subsWas : row.subs.split(';').map((x) => x.trim()).filter(Boolean);

	function reparse(n: number) {
		const p = parseIngredient(source(rows[n]));
		rows[n] = { ...rows[n], ...toRow({ ...p, section: rows[n].section, originalText: rows[n].originalText }), ...keep(rows[n]) };
	}
	const reparseAll = () => rows.forEach((_, n) => reparse(n));

	// Step links: null means "not set; guess from the text".
	let links = $state<(number[] | null)[]>(r.steps.map((s) => s.ingredients ?? null));
	const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2);
	function guess(text: string) {
		const t = ' ' + words(text).join(' ') + ' ';
		return rows.flatMap((row, k) => {
			const key = words(row.food);
			return key.length && key.some((w) => t.includes(' ' + w.replace(/(es|s)$/, ''))) ? [k] : [];
		});
	}
	const guessAll = () => (links = r.steps.map((s) => guess(s.text)));
	const toggle = (n: number, k: number) => {
		const cur = links[n] ?? guess(r.steps[n].text);
		links[n] = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k].sort((a, b) => a - b);
	};
	const label = (row: Row) => row.food || row.note || row.originalText || '—';

	let busy = $state('');
	let error = $state('');

	async function aiParse() {
		busy = 'ai';
		error = '';
		try {
			const fd = new FormData();
			fd.set('lines', JSON.stringify(rows.map(source)));
			const res = deserialize(await (await fetch('?/ai', { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } })).text());
			if (res.type === 'success') {
				const parsed = (res.data as { parsed: { quantity: number | null; unit: string | null; food: string | null; note: string | null }[] }).parsed;
				rows = rows.map((row, n) => (parsed[n] ? { ...row, ...toRow({ ...parsed[n], section: row.section, originalText: row.originalText }), ...keep(row) } : row));
			} else if (res.type === 'failure') error = String((res.data as { error?: string })?.error ?? t('The AI couldn’t parse these.'));
		} finally {
			busy = '';
		}
	}

	const payload = $derived(
		JSON.stringify({
			ingredients: rows.map((row) => ({ section: row.section, quantity: amountOf(row), unit: row.unit, food: row.food, note: row.note, substitutes: substitutesOfRow(row), refShare: shareOf(row), originalText: row.originalText })),
			links
		})
	);
	const unparsedCount = $derived(rows.filter(unparsed).length);
</script>

<svelte:head><title>{t('Parse ingredients')} · {r.name} · Ladlewell</title></svelte:head>

<div class="page stack" style="gap:22px;max-width:980px">
	<header class="stack" style="gap:6px">
		<a class="small muted back-link" href="/r/{r.slug}">← {r.name}</a>
		<h1>{t('Ingredients & steps')}</h1>
		<p class="muted">{t('Split each line into amount, unit, food and note so scaling, unit conversion, shopping lists and the pantry work well. Then pick which ingredients each step uses for cook mode.')}</p>
	</header>

	<section class="card pane stack">
		<div class="spread">
			<h2>{t('Ingredients')}</h2>
			<div class="row">
				{#if unparsedCount}<span class="chip soft sm-chip warn">{tn('{n} without a food', '{n} without a food', unparsedCount)}</span>{/if}
				<button class="btn sm ghost" type="button" onclick={reparseAll}><Icon name="list" size={16} /> {t('Parse all again')}</button>
				{#if data.ai}<button class="btn sm" type="button" onclick={aiParse} disabled={!!busy}>{busy === 'ai' ? t('Asking the AI…') : t('Parse with AI')}</button>{/if}
			</div>
		</div>
		{#if error}<p class="err small" role="alert">{error}</p>{/if}
		<div class="grid-head small muted" aria-hidden="true"><span>{t('Amount')}</span><span>{t('Unit')}</span><span>{t('Food')}</span><span>{t('Note')}</span><span></span></div>
		<ol class="ings">
			{#each rows as row, n (n)}
				{#if row.section && row.section !== rows[n - 1]?.section}<li class="sec eyebrow">{row.section}</li>{/if}
				<li class="ing" class:unparsed={unparsed(row)}>
					{#if row.originalText}<span class="orig small muted">{row.originalText}</span>{/if}
					<div class="fields">
						<input class="input" aria-label={t('Amount')} bind:value={row.quantity} inputmode="decimal" placeholder="—" />
						<input class="input" aria-label={t('Unit')} bind:value={row.unit} placeholder="—" />
						<input class="input" aria-label={t('Food')} bind:value={row.food} placeholder={t('Food')} />
						<input class="input" aria-label={t('Note')} bind:value={row.note} placeholder={t('Note')} />
						<button class="icon-btn" type="button" title={t('Parse this line again')} aria-label={t('Parse line {n} again', { n: n + 1 })} onclick={() => reparse(n)}><Icon name="list" size={16} /></button>
					</div>
					<input class="input subs-in" aria-label={t('Substitutes for line {n}', { n: n + 1 })} bind:value={row.subs} placeholder={t('Substitutes, e.g. Greek yogurt; crème fraîche')} />
					{#if row.refSlug}
						{@const auto = data.shares[n]}
						<label class="share small">
							<span>{t('Batches of “{name}” this uses', { name: row.refName })}</span>
							<input class="input" bind:value={row.share} inputmode="decimal" placeholder={auto ? formatQuantity(auto.share) : ''} />
							{#if auto && !row.share.trim()}<span class="muted">{auto.from === 'yield' ? t('Worked out from its yield.') : t('Its yield can’t be compared with this amount, so it counts as a whole batch.')}</span>{/if}
						</label>
					{/if}
				</li>
			{/each}
		</ol>
	</section>

	{#if r.steps.length}
		<section class="card pane stack">
			<div class="spread">
				<h2>{t('Which ingredients each step uses')}</h2>
				<div class="row">
					<button class="btn sm ghost" type="button" onclick={guessAll}>{t('Guess from the text')}</button>
					<button class="btn sm ghost" type="button" onclick={() => (links = r.steps.map(() => null))}>{t('Clear')}</button>
				</div>
			</div>
			<p class="small muted">{t('Dashed chips are a guess from the step’s words. Tap to set them yourself; cook mode then shows exactly these.')}</p>
			<ol class="steps">
				{#each r.steps as s, n}
					{@const set = links[n]}
					{@const on = set ?? guess(s.text)}
					<li class="stack" style="gap:8px">
						<p><b class="display">{n + 1}</b> {s.text}</p>
						<div class="chips">
							{#each rows as row, k}
								<button type="button" class="pick" class:on={on.includes(k)} class:guessed={set === null && on.includes(k)} aria-pressed={on.includes(k)} onclick={() => toggle(n, k)}>{label(row)}</button>
							{/each}
						</div>
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	<form method="POST" action="?/save" class="row savebar">
		<input type="hidden" name="payload" value={payload} />
		<a class="btn ghost" href="/r/{r.slug}">{t('Cancel')}</a>
		<button class="btn solid">{t('Save')}</button>
	</form>
</div>

<style>
	.grid-head, .fields { display: grid; grid-template-columns: 90px 110px 1.4fr 1.6fr 36px; gap: 8px; align-items: center; }
	.grid-head { padding: 0 2px; }
	.ings, .steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
	.ing { display: grid; gap: 4px; padding: 8px; border-radius: 12px; }
	.ing.unparsed { background: color-mix(in srgb, var(--ember) 10%, transparent); }
	.ing .input { min-height: 38px; padding: 6px 10px; font-size: 15px; }
	.orig { padding-left: 2px; }
	.ing .subs-in { min-height: 32px; font-size: 13px; padding: 4px 10px; border-style: dashed; }
	.share { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 2px; }
	.share .input { width: 90px; }
	.sec { margin-top: 8px; }
	.warn { background: color-mix(in srgb, var(--ember) 18%, transparent); }
	.steps p { font-family: var(--serif); font-size: 16px; line-height: 1.5; }
	.steps b { color: var(--ink-3); margin-right: 6px; }
	.chips { display: flex; flex-wrap: wrap; gap: 6px; }
	.pick, .ing :is(input, button) { scroll-margin-bottom: 96px; } /* clear of the sticky save bar */
	.pick { font: inherit; font-size: 13px; padding: 4px 11px; border-radius: 999px; border: 1px solid var(--line-strong); background: none; color: var(--ink-3); cursor: pointer; }
	.pick.on { background: var(--text); color: var(--surface); border-color: var(--text); }
	.pick.guessed { background: none; color: var(--text); border: 1.5px dashed var(--text); }
	.savebar { position: sticky; bottom: calc(env(safe-area-inset-bottom) + 12px); justify-content: flex-end; padding: 8px; border-radius: 18px; background: color-mix(in srgb, var(--surface) 85%, transparent); backdrop-filter: blur(8px); box-shadow: var(--shadow); }
	@media (max-width: 720px) {
		.grid-head { display: none; }
		.fields { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) 44px; gap: 6px; }
		.fields input:nth-child(3), .fields input:nth-child(4) { grid-column: 1 / -1; }
		.fields button { grid-row: 1; grid-column: 3; }
		.savebar { position: static; box-shadow: none; background: none; padding: 0; }
		.ing .input { min-height: 44px; padding: 5px 10px; }
	}
	@media (pointer: coarse) { .pick { min-height: 36px; padding-inline: 13px; } }
</style>
