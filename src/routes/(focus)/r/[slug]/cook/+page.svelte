<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { enhance } from '$lib/enhance.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import TimerSheet from '$lib/components/TimerSheet.svelte';
	import RecipeAssistant from '$lib/components/RecipeAssistant.svelte';
	import { formatClock, formatQuantity, formatSeconds, ingredientColumns, substitutesOf, type UnitSystem } from '$lib/format';
	import { convertText } from '$lib/convert-text';
	import { scaleFromHash, withScale } from '$lib/scaling';
	import { t, locale } from '$lib/i18n';
	import { afterNavigate } from '$app/navigation';
	import { timerHref, timers as store } from '$lib/timers.svelte';
	import { mentions } from '$lib/step-ingredients';
	import { overlay } from '$lib/overlay';
	import { goBack } from '$lib/back';

	let { data, form } = $props();
	const r = $derived(data.recipe);
	const steps = $derived(r.steps.length ? r.steps : [{ text: t('This recipe has no written method yet.'), timerSeconds: null, section: null }]);

	let wanted = $state(untrack(() => data.startStep));
	const step = $derived(Math.max(0, Math.min(steps.length - 1, wanted)));
	// The address decides the step here too: a copy saved for offline serves every one of them. It's also how one
	// recipe's timer opens another's page, which is this same page with other data.
	afterNavigate(() => {
		wanted = Math.floor(Number(new URLSearchParams(location.search).get('step'))) || 0;
		factor = scaleFromHash(location.hash);
	});
	// The amounts and units chosen on the recipe's page hold here too. Both live in the browser: the scale after
	// the # in the address, so a copy of this page saved for offline serves any of them.
	let factor = $state(1);
	let units = $state<UnitSystem>('original');
	const scale = $derived(r.settings.disableAmounts ? 1 : factor);
	const SIZES = [1, 1.25, 1.55];
	let size = $state(0);
	function nextSize() {
		size = (size + 1) % SIZES.length;
		try { localStorage.setItem('cookText', String(size)); } catch { /* private mode: it holds until you leave */ }
	}
	let panel = $state<'' | 'ingredients' | 'ask'>('');
	let sheet = $state(false);

	/** They run for the whole app (see timers.svelte.ts): between steps, and when you step out to look at the recipe. */
	const timers = $derived(store.of(r.slug));
	const elsewhere = $derived(store.elsewhere(r.slug));
	const remaining = store.remaining;
	const current = $derived(timers.find((t) => t.key === step) ?? (steps[step].timerSeconds ? null : timers.find((t) => t.key === -1)) ?? null);
	const shown = $derived(current ? remaining(current) : steps[step].timerSeconds ?? 0);
	const total = $derived(current?.total ?? steps[step].timerSeconds ?? 0);
	const progress = $derived(total ? 1 - shown / total : (step + 1) / steps.length);
	const running = $derived(!!current?.endsAt);

	function start(seconds: number, key = step, label = t('Step {n}', { n: step + 1 })) {
		store.start({ slug: r.slug, name: r.name, hash: location.hash }, key, label, seconds);
	}
	function toggle() {
		if (!current) {
			if (steps[step].timerSeconds) start(steps[step].timerSeconds!);
			else sheet = true;
		} else if (current.done) reset();
		else store.toggle(r.slug, current.key);
	}
	const reset = () => { if (current) store.remove(r.slug, current.key); };

	function go(n: number) {
		wanted = Math.max(0, Math.min(steps.length - 1, n));
		const u = new URL(location.href);
		u.searchParams.set('step', String(step));
		history.replaceState(history.state, '', u);
	}

	// Which ingredients does this step mention?
	const stepIngredients = $derived.by(() => {
		const { ingredients: linked, text } = steps[step];
		return linked ? linked.map((k) => r.ingredients[k]).filter(Boolean) : r.ingredients.filter((i) => mentions(text, i.food ?? ''));
	});

	/** A sideways swipe turns the page; not a scroll that drifts, panning a zoomed page, the phone's own edge swipe, or anything inside a sheet. */
	let touch: { x: number; y: number } | null = null;
	function touchStart(e: TouchEvent) {
		const p = e.touches[0];
		touch = panel || sheet || e.touches.length > 1 || (visualViewport?.scale ?? 1) > 1.01 || p.clientX < 24 || p.clientX > innerWidth - 24 ? null : { x: p.clientX, y: p.clientY };
	}
	function touchEnd(e: TouchEvent) {
		if (!touch) return;
		const dx = e.changedTouches[0].clientX - touch.x;
		const dy = e.changedTouches[0].clientY - touch.y;
		touch = null;
		if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) go(step + (dx < 0 ? 1 : -1));
	}
	let wake: any = null;
	onMount(() => {
		try {
			units = (localStorage.getItem('units') as UnitSystem) || 'original';
			size = Math.min(SIZES.length - 1, Math.max(0, Number(localStorage.getItem('cookText')) || 0));
		} catch { /* private mode: as written */ }
		const lock = async () => { try { wake = await (navigator as any).wakeLock?.request('screen'); } catch { /* the screen may go dark, then */ } };
		lock();
		const vis = () => { if (document.visibilityState === 'visible') lock(); };
		document.addEventListener('visibilitychange', vis);
		const key = (e: KeyboardEvent) => {
			if (panel || sheet || (e.target as HTMLElement).closest('input, textarea, select')) return;
			// Up and down scroll a long step, as everywhere else.
			if (e.key === 'ArrowRight') go(step + 1);
			else if (e.key === 'ArrowLeft') go(step - 1);
			// Space presses whatever button has focus; anywhere else it starts and pauses the timer.
			else if (e.key === ' ' && !(e.target as HTMLElement).closest('button, a, summary')) { e.preventDefault(); toggle(); }
		};
		addEventListener('keydown', key);
		return () => { wake?.release?.(); document.removeEventListener('visibilitychange', vis); removeEventListener('keydown', key); };
	});

	// ring geometry
	const R = 47;
	const C = 2 * Math.PI * R;
	const arc = 0.86; // the ring is a 310° arc, like a dial
	const knob = $derived.by(() => {
		const a = (-90 + 25 + progress * arc * 360) * (Math.PI / 180);
		return { x: 50 + R * Math.cos(a), y: 50 + R * Math.sin(a) };
	});
</script>

<svelte:head><title>{t('Cooking')} · {r.name}</title></svelte:head>

{#snippet made(main: boolean)}
	{#if form?.made}<p class="serif">{t('Enjoy it. Logged in your journal.')}</p>
	{:else}<form method="POST" action="?/made" use:enhance style="display:contents"><button class="btn caps big" class:solid={main}>{t('Done · I made this')}</button></form>{/if}
{/snippet}

<main id="main" class="cook" style:--text-scale={SIZES[size]} ontouchstart={touchStart} ontouchend={touchEnd}>
	<header class="bar">
		<a class="icon-btn" href={withScale(`/r/${r.slug}`, scale)} onclick={goBack} aria-label={t('Leave cook mode')}><Icon name="back" size={22} /></a>
		<h1 class="serif">{r.name}</h1>
		<button class="icon-btn aa serif" onclick={nextSize} aria-label={t('Text size: {n} of {total}', { n: size + 1, total: SIZES.length })}>Aa</button>
		<button class="icon-btn" onclick={() => (panel = panel === 'ingredients' ? '' : 'ingredients')} aria-label={t('Ingredients')}><Icon name="list" size={22} /></button>
	</header>

	<section class="dial" aria-label={t('Timer')}>
		<svg class="ring" viewBox="0 0 100 100" aria-hidden="true">
			<defs>
				<linearGradient id="heat" x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" stop-color="#f6c7a0" />
					<stop offset="0.6" stop-color="#e98a4f" />
					<stop offset="1" stop-color="#d4502a" />
				</linearGradient>
			</defs>
			<circle cx="50" cy="50" r={R} class="track" stroke-dasharray="{C * arc} {C}" transform="rotate(-65 50 50)" />
			<circle cx="50" cy="50" r={R} class="fill" stroke="url(#heat)" stroke-dasharray="{C * arc * Math.max(0.001, progress)} {C}" transform="rotate(-65 50 50)" />
			<circle cx={knob.x} cy={knob.y} r="2.3" class="knob" />
		</svg>
		<div class="plate-in" class:turning={running}><Plate src={r.image} alt={r.name} sizes="380px" /></div>
	</section>

	<div class="chips">
		{#if steps[step].timerSeconds}<span class="chip"><Icon name="clock" size={17} />{formatSeconds(steps[step].timerSeconds!, locale())}</span>{/if}
		{#if r.cookTemp}<span class="chip"><Icon name="thermo" size={17} />{convertText(r.cookTemp, units)}</span>{/if}
		{#if !steps[step].timerSeconds}<button class="chip" onclick={() => (sheet = true)}><Icon name="plus" size={16} /> {t('Timer')}</button>{/if}
		{#if scale !== 1}<span class="chip">{r.servings ? t('For {n}', { n: formatQuantity(r.servings * scale) }) : `${formatQuantity(scale)}×`}</span>{/if}
		{#if data.ai}<button class="chip" onclick={() => (panel = 'ask')} aria-haspopup="dialog"><Icon name="sparkle" size={15} /> {t('Ask')}</button>{/if}
	</div>

	<div class="clock display" class:done={current?.done} aria-live="off">{formatClock(shown)}</div>

	<section class="step" aria-live="polite">
		<p class="eyebrow">{t('Step {n} of {total}', { n: step + 1, total: steps.length })}{#if steps[step].section} · {steps[step].section}{/if}</p>
		<p class="text">{convertText(steps[step].text, units)}</p>
		{#if stepIngredients.length}
			<ul class="uses">{#each stepIngredients as i}{@const c = ingredientColumns(i, scale, units)}{@const subs = substitutesOf(i)}<li><span>{c.what}</span>{#if c.amount}<b>{c.amount}</b>{/if}{#if subs.length}<small class="subs">{t('or {list}', { list: subs.join(', ') })}</small>{/if}</li>{/each}</ul>
		{/if}
	</section>

	{#if elsewhere.length || timers.some((tm) => tm !== current)}
		<div class="others">
			{#each timers.filter((tm) => tm !== current) as tm}
				<button class="chip" class:ring-done={tm.done} onclick={() => tm.key >= 0 && go(tm.key)}><Icon name="clock" size={14} /> {tm.label} · {formatClock(remaining(tm))}</button>
			{/each}
			{#each elsewhere as { recipe, timer } (`${recipe.slug}:${timer.key}`)}
				<a class="chip" class:ring-done={timer.done} href={timerHref(recipe, timer)}><Icon name="clock" size={14} /> {recipe.name} · {timer.label} · {formatClock(remaining(timer))}</a>
			{/each}
		</div>
	{/if}

	<footer class="controls">
		<button class="icon-btn nav" onclick={() => go(step - 1)} disabled={step === 0} aria-label={t('Previous step')}><Icon name="back" size={24} /></button>
		<div class="main-btns">
			{#if current || steps[step].timerSeconds}
				<button class="btn caps big" onclick={toggle}>{current?.done ? t('Reset') : running ? t('Pause') : current ? t('Resume') : t('Start')}</button>
				{#if current}
					<div class="tweak">
						<button class="btn sm ghost" onclick={() => store.add(r.slug, current!.key, 60)}>{t('+1 min')}</button>
						{#if !current.done}<button class="btn sm ghost" onclick={reset}>{t('Reset')}</button>{/if}
					</div>
				{/if}
				{#if step === steps.length - 1}{@render made(!!current?.done)}{/if}
			{:else if step === steps.length - 1}
				{@render made(true)}
			{:else}
				<button class="btn caps big" onclick={() => go(step + 1)}>{t('Next step')}</button>
			{/if}
		</div>
		<button class="icon-btn nav" onclick={() => go(step + 1)} disabled={step === steps.length - 1} aria-label={t('Next step')}><Icon name="next" size={24} /></button>
	</footer>

	<nav class="dots" aria-label={t('Steps')}>
		{#each steps as _, n}<button class:on={n === step} class:timer={timers.some((tm) => tm.key === n)} onclick={() => go(n)} aria-current={n === step ? 'step' : undefined} aria-label={t('Step {n}', { n: n + 1 })}></button>{/each}
	</nav>

	{#if panel === 'ingredients'}
		<div class="veil" onclick={() => (panel = '')} role="presentation"></div>
		<div class="drawer" role="dialog" aria-modal="true" aria-label={t('Ingredients')} use:overlay={{ onclose: () => (panel = '') }}>
			<div class="spread"><h2>{t('Ingredients')}</h2><button class="icon-btn" onclick={() => (panel = '')} aria-label={t('Close')}><Icon name="x" /></button></div>
			<ul>
				{#each r.ingredients as i, n}
					{#if i.section && i.section !== r.ingredients[n - 1]?.section}<li class="sec eyebrow">{i.section}</li>{/if}
					{@const c = ingredientColumns(i, scale, units)}
					{@const subs = substitutesOf(i)}
					<li class="leader" class:hl={stepIngredients.includes(i)}><span>{c.what}{#if subs.length}<small class="subs">{t('or {list}', { list: subs.join(', ') })}</small>{/if}</span>{#if c.amount}<span class="dots"></span><span class="amt">{c.amount}</span>{/if}</li>
				{/each}
			</ul>
			<h2 style="margin-top:22px">{t('Steps')}</h2>
			<ol class="steplist">{#each steps as s, n}<li><button class:on={n === step} onclick={() => { go(n); panel = ''; }}>{convertText(s.text, units)}</button></li>{/each}</ol>
		</div>
	{/if}

	{#if panel === 'ask'}<RecipeAssistant slug={r.slug} name={r.name} {scale} step={step + 1} onclose={() => (panel = '')} />{/if}
	{#if sheet}
		<TimerSheet onclose={() => (sheet = false)} onstart={(s) => { sheet = false; start(s, steps[step].timerSeconds ? -1 : step, steps[step].timerSeconds ? t('Timer') : t('Step {n}', { n: step + 1 })); }} temp={r.cookTemp && convertText(r.cookTemp, units)} />
	{/if}
</main>

<style>
	.subs { display: block; font-family: var(--sans); font-size: 12px; color: var(--muted); font-weight: 400; }
	.cook {
		min-height: 100dvh; display: grid; grid-template-rows: auto auto auto auto 1fr auto auto auto; justify-items: center;
		padding: calc(env(safe-area-inset-top) + 8px) 20px calc(env(safe-area-inset-bottom) + 16px);
		background: radial-gradient(ellipse at 50% 0%, var(--cream), var(--blush) 75%); gap: 14px; overflow-x: hidden;
	}
	.bar { width: min(720px, 100%); display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px 44px; align-items: center; }
	.aa { font-size: 19px; }
	.bar h1 { font-size: 20px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.dial { position: relative; width: min(68vw, 46vh, 380px); aspect-ratio: 1; margin-top: 8px; }
	.ring { position: absolute; inset: -9%; width: 118%; height: 118%; overflow: visible; }
	.track { fill: none; stroke: color-mix(in srgb, var(--ink-4) 45%, transparent); stroke-width: 0.7; stroke-linecap: round; }
	.fill { fill: none; stroke-width: 1.3; stroke-linecap: round; transition: stroke-dasharray 0.3s linear; }
	.knob { fill: #fff; stroke: #d4502a; stroke-width: 0.9; filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.25)); transition: cx 0.3s linear, cy 0.3s linear; }
	.plate-in { position: absolute; inset: 0; border-radius: 50%; padding: 4%; background: color-mix(in srgb, var(--cream) 70%, transparent); box-shadow: inset 0 0 0 1px var(--line); }
	.plate-in :global(.plate) { width: 100%; height: 100%; animation: turn 120s linear infinite paused; }
	/* It turns only while a timer runs, so Pause stops everything that moves. */
	.plate-in.turning :global(.plate) { animation-play-state: running; }
	@keyframes turn { to { transform: rotate(360deg); } }
	.chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 10px; }
	.clock { font-size: clamp(54px, 13vw, 96px); line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: 0.04em; }
	.clock.done { color: var(--ember-text); animation: pulse 1s ease-in-out 4; }
	@keyframes pulse { 50% { opacity: 0.45; } }
	.step { width: min(640px, 100%); text-align: center; display: grid; gap: 10px; align-content: start; }
	.text { font-family: var(--serif); font-size: calc(clamp(21px, 2.6vw, 24px) * var(--text-scale, 1)); line-height: 1.5; }
	.uses { list-style: none; padding: 0; margin: 4px 0 0; display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
	.uses li { font-size: calc(13px * var(--text-scale, 1)); padding: 4px 10px; border-radius: 999px; background: color-mix(in srgb, var(--surface) 80%, transparent); border: 1px solid var(--line); display: flex; gap: 6px; }
	.others { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
	.ring-done { border-color: var(--ember-text); color: var(--ember-text); font-weight: 600; }
	.controls { width: min(640px, 100%); display: grid; grid-template-columns: 52px 1fr 52px; gap: 10px; align-items: start; }
	.tweak { display: flex; justify-content: center; gap: 4px; }
	.main-btns { display: grid; gap: 4px; justify-items: stretch; text-align: center; }
	.big { min-height: 56px; font-size: 19px; letter-spacing: 0.08em; }
	.nav { width: 52px; height: 52px; margin-top: 2px; border: 1px solid var(--line-strong); }
	.nav:disabled { opacity: 0.3; }
	.dots { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; max-width: 90vw; }
	nav.dots { gap: 0; }
	/* The dot is small; what you tap isn't. */
	.dots button { width: 26px; height: 28px; border: 0; padding: 0; background: none; display: grid; place-items: center; cursor: pointer; }
	.dots button::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--ink-3); transition: transform 0.2s var(--ease); }
	.dots button.on::before { background: var(--text); transform: scale(1.35); }
	.dots button.timer::before { background: var(--ember-text); }
	/* Held sideways on a stand: the plate and clock on one side, the step and controls on the other. */
	@media (max-height: 480px) and (orientation: landscape) {
		.cook { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); grid-template-rows: auto minmax(0, 1fr) auto auto auto; gap: 6px 28px; padding-inline: max(20px, env(safe-area-inset-left)) max(20px, env(safe-area-inset-right)); padding-block: 4px calc(var(--safe-b) + 4px); }
		.bar { grid-column: 1 / -1; width: 100%; }
		.dial { grid-column: 1; grid-row: 2 / 4; width: min(30vw, 48vh); align-self: center; margin: 0; }
		.clock { grid-column: 1; grid-row: 4; font-size: 44px; }
		.chips { grid-column: 1; grid-row: 5; }
		.step { grid-column: 2; grid-row: 2; align-self: center; }
		.others { grid-column: 2; grid-row: 3; }
		.controls { grid-column: 2; grid-row: 4; }
		nav.dots { grid-column: 2; grid-row: 5; }
	}
	.veil { position: fixed; inset: 0; background: rgba(30, 18, 10, 0.3); z-index: 30; }
	.drawer { position: fixed; z-index: 31; right: 0; top: 0; bottom: 0; width: min(420px, 92vw); background: var(--cream); padding: calc(var(--safe-t) + 16px) 20px calc(var(--safe-b) + 24px); overflow: auto; overscroll-behavior: contain; outline: none; box-shadow: var(--shadow); animation: slide 0.3s var(--ease); }
	@keyframes slide { from { transform: translateX(30px); opacity: 0; } }
	.drawer ul { list-style: none; padding: 0; margin: 10px 0 0; font-family: var(--serif); font-size: calc(16px * var(--text-scale, 1)); }
	.drawer .hl { background: color-mix(in srgb, var(--ember) 14%, transparent); border-radius: 6px; padding-inline: 6px; }
	.sec { margin-top: 12px; }
	.steplist { padding-left: 22px; display: grid; gap: 6px; }
	.steplist button { width: 100%; border: 0; background: none; text-align: left; cursor: pointer; font-family: var(--serif); font-size: 15px; padding: 8px; border-radius: 8px; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.steplist button.on { background: var(--blush); }
</style>
