<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Icon from '$lib/components/Icon.svelte';
	import Plate from '$lib/components/Plate.svelte';
	import TimerSheet from '$lib/components/TimerSheet.svelte';
	import { formatClock, formatMinutes, ingredientColumns, substitutesOf } from '$lib/format';
	import { t, locale } from '$lib/i18n';
	import { page } from '$app/state';

	let { data, form } = $props();
	const r = data.recipe;
	const steps = $derived(r.steps.length ? r.steps : [{ text: t('This recipe has no written method yet.'), timerSeconds: null, section: null }]);

	let step = $state(Math.min(data.startStep, steps.length - 1));
	let panel = $state<'' | 'ingredients' | 'steps'>('');
	let sheet = $state(false);
	let now = $state(Date.now());

	/** Timers keep running while you move between steps. key = step index, or -1 for a custom timer. */
	type Timer = { key: number; label: string; total: number; endsAt: number | null; left: number; done: boolean };
	let timers = $state<Timer[]>([]);
	const current = $derived(timers.find((t) => t.key === step) ?? (steps[step].timerSeconds ? null : timers.find((t) => t.key === -1)) ?? null);
	const remaining = (t: Timer) => (t.endsAt ? Math.max(0, (t.endsAt - now) / 1000) : t.left);
	const shown = $derived(current ? remaining(current) : steps[step].timerSeconds ?? 0);
	const total = $derived(current?.total ?? steps[step].timerSeconds ?? 0);
	const progress = $derived(total ? 1 - shown / total : (step + 1) / steps.length);
	const running = $derived(!!current?.endsAt);

	function start(seconds: number, key = step, label = t('Step {n}', { n: step + 1 })) {
		const existing = timers.find((t) => t.key === key);
		if (existing) {
			existing.endsAt = Date.now() + existing.left * 1000;
			return;
		}
		timers.push({ key, label, total: seconds, endsAt: Date.now() + seconds * 1000, left: seconds, done: false });
		if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission?.().catch(() => {});
	}
	function toggle() {
		if (!current) {
			if (steps[step].timerSeconds) start(steps[step].timerSeconds!);
			else sheet = true;
			return;
		}
		if (current.done) return reset(current);
		if (current.endsAt) {
			current.left = remaining(current);
			current.endsAt = null;
		} else current.endsAt = Date.now() + current.left * 1000;
	}
	function reset(t: Timer) { timers = timers.filter((x) => x !== t); }
	function addTime(t: Timer, s: number) {
		t.total += s;
		if (t.endsAt) t.endsAt += s * 1000; else t.left += s;
		t.done = false;
	}

	/**
	 * Phones only show notifications through the service worker (`new Notification` throws on Android), and
	 * want a PNG icon; tapping it brings this page back.
	 */
	async function notify(body: string) {
		if (!('Notification' in window) || Notification.permission !== 'granted') return;
		const opts: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = { body, icon: page.data.icons?.i192 ?? '/icons/icon-192.png', tag: `${r.slug}:${body}`, renotify: true, data: { url: location.pathname + location.search }, vibrate: [200, 100, 200] };
		try {
			const reg = await navigator.serviceWorker?.getRegistration();
			if (reg) return await reg.showNotification(r.name, opts);
			new Notification(r.name, opts);
		} catch {
			/* the chime already played */
		}
	}

	let ctx: AudioContext | null = null;
	function chime() {
		try {
			ctx ??= new AudioContext();
			[0, 0.35, 0.7].forEach((d, i) => {
				const o = ctx!.createOscillator();
				const g = ctx!.createGain();
				o.frequency.value = [880, 1175, 1568][i];
				g.gain.setValueAtTime(0.0001, ctx!.currentTime + d);
				g.gain.exponentialRampToValueAtTime(0.3, ctx!.currentTime + d + 0.02);
				g.gain.exponentialRampToValueAtTime(0.0001, ctx!.currentTime + d + 0.9);
				o.connect(g).connect(ctx!.destination);
				o.start(ctx!.currentTime + d);
				o.stop(ctx!.currentTime + d + 1);
			});
		} catch {}
		navigator.vibrate?.([300, 120, 300, 120, 600]);
	}

	function go(n: number) {
		step = Math.max(0, Math.min(steps.length - 1, n));
		const u = new URL(location.href);
		u.searchParams.set('step', String(step));
		history.replaceState(history.state, '', u);
	}

	// Which ingredients does this step mention?
	const words = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
	const stepIngredients = $derived.by(() => {
		const linked = steps[step].ingredients;
		if (linked) return linked.map((k) => r.ingredients[k]).filter(Boolean);
		const text = ' ' + words(steps[step].text).join(' ') + ' ';
		return r.ingredients.filter((i) => {
			const f = (i.food ?? '').toLowerCase().replace(/[^a-z\s]/g, ' ').trim();
			if (!f) return false;
			const key = f.split(/\s+/).filter((w) => w.length > 2);
			return key.length > 0 && key.some((w) => text.includes(' ' + w.replace(/(es|s)$/, '')));
		});
	});

	let touchX = 0;
	let wake: any = null;
	onMount(() => {
		const tick = setInterval(() => {
			now = Date.now();
			for (const tm of timers) {
				if (tm.endsAt && !tm.done && tm.endsAt <= now) {
					tm.done = true;
					tm.left = 0;
					tm.endsAt = null;
					chime();
					if (document.hidden) notify(t('{label} timer is done', { label: tm.label }));
				}
			}
		}, 250);
		const lock = async () => { try { wake = await (navigator as any).wakeLock?.request('screen'); } catch {} };
		lock();
		const vis = () => document.visibilityState === 'visible' && lock();
		document.addEventListener('visibilitychange', vis);
		const key = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement).closest('input, textarea')) return;
			if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go(step + 1);
			else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go(step - 1);
			else if (e.key === ' ') { e.preventDefault(); toggle(); }
			else if (e.key === 'Escape') panel = '';
		};
		addEventListener('keydown', key);
		return () => { clearInterval(tick); wake?.release?.(); document.removeEventListener('visibilitychange', vis); removeEventListener('keydown', key); };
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

<main class="cook" ontouchstart={(e) => (touchX = e.touches[0].clientX)} ontouchend={(e) => { const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 70) go(step + (dx < 0 ? 1 : -1)); }}>
	<header class="bar">
		<a class="icon-btn" href="/r/{r.slug}" aria-label={t('Leave cook mode')}><Icon name="back" size={22} /></a>
		<h1 class="serif">{r.name}</h1>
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
		<div class="plate-in"><Plate src={r.image} alt={r.name} /></div>
	</section>

	<div class="chips">
		{#if steps[step].timerSeconds}<span class="chip"><Icon name="clock" size={17} />{formatMinutes(Math.round(steps[step].timerSeconds! / 60), locale()) || `${steps[step].timerSeconds}s`}</span>{/if}
		{#if r.cookTemp}<span class="chip"><Icon name="thermo" size={17} />{r.cookTemp}</span>{/if}
		{#if !steps[step].timerSeconds}<button class="chip" onclick={() => (sheet = true)}><Icon name="plus" size={16} /> {t('Timer')}</button>{/if}
	</div>

	<div class="clock display" class:done={current?.done} aria-live="off">{formatClock(shown)}</div>

	<section class="step" aria-live="polite">
		<p class="eyebrow">{t('Step {n} of {total}', { n: step + 1, total: steps.length })}{#if steps[step].section} · {steps[step].section}{/if}</p>
		<p class="text">{steps[step].text}</p>
		{#if stepIngredients.length}
			<ul class="uses">{#each stepIngredients as i}{@const c = ingredientColumns(i)}{@const subs = substitutesOf(i)}<li><span>{c.what}</span>{#if c.amount}<b>{c.amount}</b>{/if}{#if subs.length}<small class="subs">{t('or {list}', { list: subs.join(', ') })}</small>{/if}</li>{/each}</ul>
		{/if}
	</section>

	{#if timers.filter((tm) => tm !== current).length}
		<div class="others">
			{#each timers.filter((tm) => tm !== current) as tm}
				<button class="chip" class:ring-done={tm.done} onclick={() => tm.key >= 0 && go(tm.key)}><Icon name="clock" size={14} /> {tm.label} · {formatClock(remaining(tm))}</button>
			{/each}
		</div>
	{/if}

	<footer class="controls">
		<button class="icon-btn nav" onclick={() => go(step - 1)} disabled={step === 0} aria-label={t('Previous step')}><Icon name="back" size={24} /></button>
		<div class="main-btns">
			{#if current || steps[step].timerSeconds}
				<button class="btn caps big" onclick={toggle}>{current?.done ? t('Reset') : running ? t('Pause') : current ? t('Resume') : t('Start')}</button>
				{#if current}<button class="btn sm ghost" onclick={() => addTime(current!, 60)}>{t('+1 min')}</button>{/if}
			{:else if step === steps.length - 1}
				{#if form?.made}<p class="serif">{t('Enjoy it. Logged in your journal.')}</p>
				{:else}<form method="POST" action="?/made" use:enhance style="display:contents"><button class="btn solid caps big">{t('Done · I made this')}</button></form>{/if}
			{:else}
				<button class="btn caps big" onclick={() => go(step + 1)}>{t('Next step')}</button>
			{/if}
		</div>
		<button class="icon-btn nav" onclick={() => go(step + 1)} disabled={step === steps.length - 1} aria-label={t('Next step')}><Icon name="next" size={24} /></button>
	</footer>

	<nav class="dots" aria-label={t('Steps')}>
		{#each steps as _, n}<button class:on={n === step} class:timer={timers.some((tm) => tm.key === n)} onclick={() => go(n)} aria-label={t('Step {n}', { n: n + 1 })}></button>{/each}
	</nav>

	{#if panel === 'ingredients'}
		<div class="veil" onclick={() => (panel = '')} role="presentation"></div>
		<aside class="drawer" aria-label={t('Ingredients')}>
			<div class="spread"><h2>{t('Ingredients')}</h2><button class="icon-btn" onclick={() => (panel = '')} aria-label={t('Close')}><Icon name="x" /></button></div>
			<ul>
				{#each r.ingredients as i, n}
					{#if i.section && i.section !== r.ingredients[n - 1]?.section}<li class="sec eyebrow">{i.section}</li>{/if}
					{@const c = ingredientColumns(i)}
					{@const subs = substitutesOf(i)}
					<li class="leader" class:hl={stepIngredients.includes(i)}><span>{c.what}{#if subs.length}<small class="subs">{t('or {list}', { list: subs.join(', ') })}</small>{/if}</span>{#if c.amount}<span class="dots"></span><span class="amt">{c.amount}</span>{/if}</li>
				{/each}
			</ul>
			<h2 style="margin-top:22px">{t('Steps')}</h2>
			<ol class="steplist">{#each steps as s, n}<li><button class:on={n === step} onclick={() => { go(n); panel = ''; }}>{s.text}</button></li>{/each}</ol>
		</aside>
	{/if}

	{#if sheet}
		<TimerSheet onclose={() => (sheet = false)} onstart={(s) => { sheet = false; start(s, steps[step].timerSeconds ? -1 : step, steps[step].timerSeconds ? t('Timer') : t('Step {n}', { n: step + 1 })); }} temp={r.cookTemp} />
	{/if}
</main>

<style>
	.subs { display: block; font-family: var(--sans); font-size: 12px; color: var(--muted); font-weight: 400; }
	.cook {
		min-height: 100dvh; display: grid; grid-template-rows: auto auto auto auto 1fr auto auto auto; justify-items: center;
		padding: calc(env(safe-area-inset-top) + 8px) 20px calc(env(safe-area-inset-bottom) + 16px);
		background: radial-gradient(ellipse at 50% 0%, var(--cream), var(--blush) 75%); gap: 14px; overflow-x: hidden;
	}
	.bar { width: min(720px, 100%); display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; }
	.bar h1 { font-size: 20px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.dial { position: relative; width: min(68vw, 46vh, 380px); aspect-ratio: 1; margin-top: 8px; }
	.ring { position: absolute; inset: -9%; width: 118%; height: 118%; overflow: visible; }
	.track { fill: none; stroke: color-mix(in srgb, var(--ink-4) 45%, transparent); stroke-width: 0.7; stroke-linecap: round; }
	.fill { fill: none; stroke-width: 1.3; stroke-linecap: round; transition: stroke-dasharray 0.3s linear; }
	.knob { fill: #fff; stroke: #d4502a; stroke-width: 0.9; filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.25)); transition: cx 0.3s linear, cy 0.3s linear; }
	.plate-in { position: absolute; inset: 0; border-radius: 50%; padding: 4%; background: color-mix(in srgb, var(--cream) 70%, transparent); box-shadow: inset 0 0 0 1px var(--line); }
	.plate-in :global(.plate) { width: 100%; height: 100%; animation: turn 120s linear infinite; }
	@keyframes turn { to { transform: rotate(360deg); } }
	.chips { display: flex; gap: 10px; margin-top: 10px; }
	.clock { font-size: clamp(54px, 13vw, 96px); line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: 0.04em; }
	.clock.done { color: var(--ember); animation: pulse 1s ease-in-out infinite; }
	@keyframes pulse { 50% { opacity: 0.45; } }
	.step { width: min(640px, 100%); text-align: center; display: grid; gap: 10px; align-content: start; }
	.text { font-family: var(--serif); font-size: clamp(19px, 2.6vw, 24px); line-height: 1.5; }
	.uses { list-style: none; padding: 0; margin: 4px 0 0; display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
	.uses li { font-size: 13px; padding: 4px 10px; border-radius: 999px; background: color-mix(in srgb, var(--surface) 80%, transparent); border: 1px solid var(--line); display: flex; gap: 6px; }
	.others { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
	.ring-done { border-color: var(--ember); color: var(--ember); }
	.controls { width: min(640px, 100%); display: grid; grid-template-columns: 52px 1fr 52px; gap: 10px; align-items: center; }
	.main-btns { display: grid; gap: 4px; justify-items: stretch; text-align: center; }
	.big { min-height: 56px; font-size: 19px; letter-spacing: 0.08em; }
	.nav { width: 52px; height: 52px; border: 1px solid var(--line); }
	.nav:disabled { opacity: 0.3; }
	.dots { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; max-width: 90vw; }
	.dots button { width: 8px; height: 8px; border-radius: 50%; border: 0; padding: 0; background: var(--ink-4); opacity: 0.5; cursor: pointer; }
	.dots button.on { opacity: 1; background: var(--text); transform: scale(1.3); }
	.dots button.timer { background: var(--ember); opacity: 1; }
	.veil { position: fixed; inset: 0; background: rgba(30, 18, 10, 0.3); z-index: 30; }
	.drawer { position: fixed; z-index: 31; right: 0; top: 0; bottom: 0; width: min(420px, 92vw); background: var(--cream); padding: 22px; overflow: auto; box-shadow: var(--shadow); animation: slide 0.3s var(--ease); }
	@keyframes slide { from { transform: translateX(30px); opacity: 0; } }
	.drawer ul { list-style: none; padding: 0; margin: 10px 0 0; font-family: var(--serif); }
	.drawer .hl { background: color-mix(in srgb, var(--ember) 14%, transparent); border-radius: 6px; padding-inline: 6px; }
	.sec { margin-top: 12px; }
	.steplist { padding-left: 22px; display: grid; gap: 6px; }
	.steplist button { border: 0; background: none; text-align: left; cursor: pointer; font-family: var(--serif); font-size: 15px; padding: 4px 6px; border-radius: 6px; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.steplist button.on { background: var(--blush); }
</style>
