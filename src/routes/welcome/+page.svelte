<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { formatClock, formatMinutes, ingredientColumns, type UnitSystem } from '$lib/format';
	import type { Ingredient } from '$lib/types';
	let { data } = $props();

	const GITHUB = 'https://github.com/TheShield2594/ladlewell';

	// The way in that fits this server: setting it up, signing up, or signing in.
	const start = $derived(
		data.signedIn ? { href: '/', label: 'Open your kitchen' }
		: data.firstRun ? { href: '/setup', label: 'Set up your kitchen' }
		: data.allowSignup ? { href: '/register', label: 'Create an account' }
		: { href: '/login', label: 'Sign in' }
	);

	// One dinner runs through the whole page: read here, cooked in cook mode, bought on the list.
	// Amounts go through the same code as the app's own recipe page.
	const SERVES = 4;
	const ragu: Ingredient[] = [
		{ food: 'Beef chuck', quantity: 800, unit: 'g' },
		{ food: 'Pappardelle', quantity: 400, unit: 'g' },
		{ food: 'Plum tomatoes', quantity: 800, unit: 'g' },
		{ food: 'Red wine', quantity: 250, unit: 'ml' },
		{ food: 'Onion', quantity: 1 },
		{ food: 'Carrots', quantity: 2 },
		{ food: 'Garlic', quantity: 3, unit: 'clove' },
		{ food: 'Thyme', quantity: 4, unit: 'sprig' },
		{ food: 'Olive oil', quantity: 2, unit: 'tbsp' },
		{ food: 'Parmesan', quantity: 40, unit: 'g' }
	];
	const steps: { text: string; minutes?: number; uses: string[] }[] = [
		{ text: 'Brown the beef in the olive oil, in batches, for 10 minutes.', minutes: 10, uses: ['Beef chuck', 'Olive oil'] },
		{ text: 'Soften the onion, carrots and garlic for 8 minutes.', minutes: 8, uses: ['Onion', 'Carrots', 'Garlic'] },
		{ text: 'Add the wine, tomatoes and thyme. Simmer for 2 hours, lid ajar.', minutes: 120, uses: ['Red wine', 'Plum tomatoes', 'Thyme'] },
		{ text: 'Boil the pappardelle for 4 minutes, toss with the ragù and finish with Parmesan.', minutes: 4, uses: ['Pappardelle', 'Parmesan'] }
	];

	let servings = $state(SERVES);
	let units = $state<UnitSystem>('original');
	const scale = $derived(servings / SERVES);

	const sources = [
		['Any recipe website', 'paste the link'],
		['YouTube, TikTok, Instagram', 'paste the link'],
		['A page in a cookbook', 'a photo, read by your AI provider'],
		['Text, HTML or JSON', 'paste it in'],
		['Mealie', 'photos, ratings, plans, lists, pantry'],
		['Paprika, Tandoor, Nextcloud Cookbook', 'the export file'],
		['Copy Me That, Recipe Keeper, Plan to Eat', 'the export file']
	];

	const week: { d: string; dish: string; plate?: string; from?: string }[] = [
		{ d: 'Mon', dish: 'Saffron chicken broth', plate: 'broth' },
		{ d: 'Tue', dish: 'Burrata & heirloom tomatoes', plate: 'burrata' },
		{ d: 'Wed', dish: 'Eating out' },
		{ d: 'Thu', dish: 'Beef ragù pappardelle', plate: 'ragu' },
		{ d: 'Fri', dish: 'Something from #pizza' },
		{ d: 'Sat', dish: 'Lemon olive oil cake', plate: 'cake' },
		{ d: 'Sun', dish: 'Nothing yet' }
	];

	// `ragu`: how much of the line is for the ragù, so it follows the servings picked on the recipe.
	type Item = Ingredient & { ragu?: number };
	const aisles: { name: string; color: string; items: Item[] }[] = [
		{ name: 'Produce', color: '#6f7d5c', items: [{ food: 'Heirloom tomatoes', quantity: 600, unit: 'g' }, { food: 'Onions', quantity: 1, ragu: 1 }, { food: 'Basil', quantity: 1, unit: 'bunch' }] },
		{ name: 'Butcher', color: '#a63a2b', items: [{ food: 'Beef chuck', ragu: 800, unit: 'g' }, { food: 'Chicken thighs', quantity: 500, unit: 'g' }] },
		{ name: 'Dairy', color: '#c9a227', items: [{ food: 'Burrata', quantity: 2 }] },
		{ name: 'Cupboard', color: '#8a6a4f', items: [{ food: 'Pappardelle', ragu: 400, unit: 'g' }, { food: 'Plum tomatoes', ragu: 800, unit: 'g' }, { food: 'Red wine', ragu: 250, unit: 'ml' }] }
	];
	const needed = (i: Item) => (i.quantity ?? 0) + (i.ragu ?? 0) * scale;
	const listed = (i: Item) => ingredientColumns({ ...i, quantity: needed(i) }, 1, units);

	const canMake = [
		{ dish: 'Lemon olive oil cake', plate: 'cake', missing: '' },
		{ dish: 'Saffron chicken broth', plate: 'broth', missing: 'chicken thighs, onions' },
		{ dish: 'Burrata & heirloom tomatoes', plate: 'burrata', missing: 'burrata, heirloom tomatoes, basil' },
		{ dish: 'Beef ragù pappardelle', plate: 'ragu', missing: 'beef chuck, onions, pappardelle, plum tomatoes, red wine' }
	];

	const facts = [
		['Runs as', 'one Docker container, amd64 or arm64'],
		['Keeps your data in', 'a SQLite file and a folder of photos'],
		['Signs people in with', 'a password, OpenID Connect or LDAP'],
		['Shared by', 'one household, or several'],
		['Speaks', '16 languages, chosen per person'],
		['Backs up', 'on a schedule, with restore']
	];
	const command = `docker run -d --name ladlewell \\
  -p 3000:3000 -v ladlewell-data:/data \\
  -e ORIGIN=http://localhost:3000 \\
  ghcr.io/theshield2594/ladlewell:latest`;

	// Cook mode, working: every step keeps its own timer, as in the app. The ragù is already simmering.
	let step = $state(2);
	let timers = $state(steps.map((s, i) => ({ left: i === 2 ? 72 * 60 + 36 : (s.minutes ?? 0) * 60, running: i === 2, endsAt: 0 })));
	const total = $derived((steps[step].minutes ?? 0) * 60);
	const timer = $derived(timers[step]);
	const others = $derived(timers.map((t, i) => ({ ...t, i })).filter((t) => t.i !== step && t.running));
	const R = 47, C = 2 * Math.PI * R, ARC = 0.86;
	const progress = $derived(total ? Math.max(0.001, Math.min(1, 1 - timer.left / total)) : 0.001);

	function toggle() {
		if (timer.left <= 0) timers[step].left = total;
		else if (timer.running) {
			catchUp(step);
			timers[step].running = false;
		} else run(step);
	}
	// Counted from an end time, as in the app: browsers slow the ticks of a tab in the background.
	function run(i: number) {
		timers[i].endsAt = Date.now() + timers[i].left * 1000;
		timers[i].running = true;
	}
	function catchUp(i: number) {
		timers[i].left = Math.max(0, Math.round((timers[i].endsAt - Date.now()) / 1000));
		timers[i].running = timers[i].left > 0;
	}
	function cookFrom(i: number) {
		step = i;
		if (timers[i].running) return;
		if (timers[i].left <= 0) timers[i].left = (steps[i].minutes ?? 0) * 60;
		run(i);
	}

	let canCopy = $state(false);
	let copied = $state(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(command);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch { canCopy = false; }
	}

	onMount(() => {
		// Browsers only offer the clipboard on https and localhost.
		canCopy = !!navigator.clipboard;
		timers.forEach((t, i) => t.running && run(i));
		const tick = setInterval(() => {
			timers.forEach((t, i) => t.running && catchUp(i));
		}, 1000);
		return () => clearInterval(tick);
	});
</script>

<svelte:head>
	<title>Ladlewell · Your recipes, kept well.</title>
	<meta name="description" content="A calm, self-hosted recipe keeper, cook-along timer, meal planner, shopping list and pantry. Import from anywhere, cook one step at a time, and keep it all on your own server." />
	<meta property="og:title" content="Ladlewell · Your recipes, kept well." />
	<meta property="og:description" content="A calm, self-hosted recipe keeper, cook-along timer, meal planner, shopping list and pantry." />
	<meta property="og:image" content="/welcome/plate-ragu.webp" />
	<link rel="preload" as="image" href="/welcome/plate-ragu.webp" />
</svelte:head>

{#snippet plate(name: string, alt = '')}
	<span class="plate"><img src="/welcome/plate-{name}.webp" {alt} width="720" height="720" loading="lazy" /></span>
{/snippet}

<div class="welcome" lang="en">
	<header class="nav">
		<a href="/welcome" class="home" aria-label="Ladlewell home"><Logo size={34} /></a>
		<nav aria-label="Sections">
			<a href="#import">Import</a>
			<a href="#cook">Cook</a>
			<a href="#plan">Plan &amp; shop</a>
			<a href="#pantry">Pantry</a>
			<a href="#host">Self-host</a>
		</nav>
		<div class="actions">
			{#if !data.signedIn && start.href !== '/login'}<a class="btn ghost sm" href="/login">Sign in</a>{/if}
			<a class="btn solid sm" href={start.href}>{start.label}</a>
		</div>
	</header>

	<main id="main">
		<section class="hero wrap">
			<h1>Your recipes, kept well.</h1>
			<p class="lede">
				Bring recipes in from anywhere, cook them one step at a time, plan the week and shop it in one tap.
				Everything stays on a server you own.
			</p>
			<div class="cta">
				<a class="btn solid big" href={start.href}>{start.label}</a>
				<a class="btn big" href="#host">Run your own</a>
				{#if data.explore}<a class="browse" href="/explore">Browse the public recipes</a>{/if}
			</div>

			<article class="sheet" aria-labelledby="ragu">
				<div class="sheet-plate"><span class="plate"><img src="/welcome/plate-ragu.webp" alt="Beef ragù with pappardelle, thyme and shaved Parmesan in a black bowl" width="720" height="720" fetchpriority="high" /></span></div>
				<div class="sheet-cook">
					<a class="btn solid" href="#stage" onclick={() => cookFrom(0)}><Icon name="play" size={16} />Start cooking</a>
					<span class="muted">about {formatMinutes(150)}</span>
				</div>

				<div class="ings">
					<h2 id="ragu">Beef ragù pappardelle</h2>
					<div class="controls">
						<div class="stepper" role="group" aria-label="Servings">
							<button onclick={() => (servings = Math.max(1, servings - 1))} disabled={servings === 1} aria-label="Fewer servings"><Icon name="minus" size={16} /></button>
							<span aria-live="polite"><b>{servings}</b> {servings === 1 ? 'serving' : 'servings'}</span>
							<button onclick={() => (servings = Math.min(24, servings + 1))} disabled={servings === 24} aria-label="More servings"><Icon name="plus" size={16} /></button>
						</div>
						<div class="units" role="group" aria-label="Units">
							<button aria-pressed={units === 'original'} onclick={() => (units = 'original')}>Metric</button>
							<button aria-pressed={units === 'us'} onclick={() => (units = 'us')}>US</button>
						</div>
					</div>
					<ul class="plain">
						{#each ragu as i}
							{@const c = ingredientColumns(i, scale, units)}
							<li class="leader"><span>{c.what}</span><span class="dots"></span><span class="amt">{c.amount}</span></li>
						{/each}
					</ul>
				</div>

				<div class="method">
					<h3>Method</h3>
					<ol class="plain">
						{#each steps as s, i}
							<li>
								<span class="num display" aria-hidden="true">{i + 1}</span>
								<div>
									<p>{s.text}</p>
									{#if s.minutes}<a class="chip timer" href="#stage" onclick={() => cookFrom(i)} aria-label="Start the {formatMinutes(s.minutes)} timer in cook mode"><Icon name="clock" size={15} />{formatMinutes(s.minutes)} timer</a>{/if}
								</div>
							</li>
						{/each}
					</ol>
				</div>
			</article>
		</section>

		<section class="import wrap" id="import">
			<div class="split">
				<div class="copy">
					<h2>Bring in every recipe you already have</h2>
					<p>
						Paste a link and the recipe arrives tidy: no life story, no pop-ups. Moving from another app
						brings the whole library over at once. Ingredients are read as amount, unit and food, which is
						why the ragù above can change its servings.
					</p>
				</div>
				<ul class="plain sources">
					{#each sources as [from, how]}
						<li class="leader"><span>{from}</span><span class="dots"></span><span class="how">{how}</span></li>
					{/each}
				</ul>
			</div>
			<figure class="shot"><img src="/welcome/shot-home.webp" alt="The recipe library, with tonight's dinner and the week ahead" width="1200" height="1125" loading="lazy" /></figure>
		</section>

		<section class="cook" id="cook">
			<img class="stove" src="/welcome/stove.webp" alt="A copper ladle resting on a pot of stew, with an open handwritten recipe book beside it" width="896" height="1120" loading="lazy" />
			<div class="cook-body">
				<div class="copy">
					<h2>Cook one step at a time</h2>
					<p>
						Cook mode fills the screen with just the step in front of you. Timers are picked up from the text,
						and several can run at once. A chime, a buzz and a notification tell you when. The screen stays
						awake, and a swipe moves you on.
					</p>
				</div>
				<div class="stage" id="stage" role="group" aria-label="Cook mode, with the beef ragù">
					<div class="dial">
						<svg viewBox="0 0 100 100" aria-hidden="true">
							<circle class="track" cx="50" cy="50" r={R} stroke-dasharray="{C * ARC} {C}" transform="rotate(-65 50 50)" />
							<circle class="fill" cx="50" cy="50" r={R} stroke-dasharray="{C * ARC * progress} {C}" transform="rotate(-65 50 50)" />
						</svg>
						{@render plate('ragu')}
					</div>
					<div class="now">
						<p class="clock display" role="timer" aria-live="off">{formatClock(timer.left)}</p>
						<div class="step" aria-live="polite">
							<p class="of">Step {step + 1} of {steps.length}</p>
							<p class="text">{steps[step].text}</p>
							<ul class="plain uses">{#each steps[step].uses as u}<li>{u}</li>{/each}</ul>
						</div>
						<div class="keys">
							<button class="round" onclick={() => (step -= 1)} disabled={step === 0} aria-label="Previous step"><Icon name="back" size={22} /></button>
							<button class="btn caps big" onclick={toggle}>{timer.left <= 0 ? 'Reset' : timer.running ? 'Pause' : timer.left < total ? 'Resume' : 'Start'}</button>
							<button class="round" onclick={() => (step += 1)} disabled={step === steps.length - 1} aria-label="Next step"><Icon name="next" size={22} /></button>
						</div>
						<div class="running">
							{#each others as o (o.i)}
								<button class="chip" onclick={() => (step = o.i)}><Icon name="clock" size={14} />Step {o.i + 1} · {formatClock(o.left)}</button>
							{/each}
						</div>
					</div>
				</div>
			</div>
		</section>

		<section class="plan wrap" id="plan">
			<div class="split">
				<h2>Plan the week, then shop for it once</h2>
				<p>
					Drag dinners between days, set a rule (Friday is pizza), or let <b>Surprise me</b> pick something you
					haven’t made in a while. <b>Shop for the week</b> merges it all into one list, in your store’s aisle
					order.
				</p>
			</div>
			<ol class="plain week">
				{#each week as w}
					<li class:open={!w.plate}>
						<span class="day">{w.d}</span>
						{#if w.plate}{@render plate(w.plate)}{:else}<span class="bare" aria-hidden="true"></span>{/if}
						<span class="dish">{w.dish}</span>
					</li>
				{/each}
			</ol>

			<div class="list card">
				<div class="list-head"><h3>Shopping</h3><p class="muted">From 4 recipes, with the ragù for {servings}</p></div>
				<div class="aisles">
					{#each aisles as a}
						<div>
							<h4><span class="swatch" style="background:{a.color}"></span>{a.name}</h4>
							<ul class="plain">
								<!-- Needing a different amount makes it a new line, so it isn't still ticked off. -->
								{#each a.items as i (`${i.food} ${needed(i)}`)}
									{@const c = listed(i)}
									<li><label class="leader"><input type="checkbox" /><span class="what">{c.what}</span><span class="dots"></span><span class="amt">{c.amount}</span></label></li>
								{/each}
							</ul>
						</div>
					{/each}
				</div>
				<p class="muted left-off">Left off, because the pantry has them: carrots, eggs, flour, garlic, lemons, olive oil, Parmesan and thyme. The list works offline in the shop and syncs when you’re back.</p>
			</div>
		</section>

		<section class="pantry wrap" id="pantry">
			<img class="market" src="/welcome/market.webp" alt="Carrots, lemons, eggs, flour, garlic, rosemary and Parmesan laid out on linen" width="1344" height="752" loading="lazy" />
			<div class="split">
				<div class="copy">
					<h2>See what you can make with what’s in</h2>
					<p>
						Track what’s on the shelf, when it’s best by, and what’s running low. Put the shopping away in a tap,
						and “I made this” takes out what you used. Ask <b>What can I make?</b> and the recipes missing the
						least come first.
					</p>
				</div>
				<ol class="plain rank">
					{#each canMake as r}
						<li>{@render plate(r.plate)}<div><p class="dish">{r.dish}</p><p class="muted">{r.missing ? `Missing: ${r.missing}` : 'You have every ingredient'}</p></div></li>
					{/each}
				</ol>
			</div>
		</section>

		<section class="host" id="host">
			<div class="wrap split">
				<div class="copy">
					<h2>Run it on your own server</h2>
					<p>
						Ladlewell is open source. There are no ads, no feed and no account with anyone but you. If you serve it
						from another address, set <code>ORIGIN</code> to that address.
					</p>
					<a class="btn" href={GITHUB} rel="noopener">View on GitHub</a>
				</div>
				<div class="run">
					<div class="terminal">
						<pre aria-label="Run Ladlewell with Docker"><code>{command}</code></pre>
						{#if canCopy}<button class="btn sm" onclick={copy}><span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span></button>{/if}
					</div>
					<dl class="facts">
						{#each facts as [k, v]}<div class="leader"><dt>{k}<span class="dots"></span></dt><dd>{v}</dd></div>{/each}
					</dl>
				</div>
			</div>
		</section>

		<section class="closing wrap">
			<h2>Start with tonight’s recipe</h2>
			<div class="cta">
				<a class="btn solid big" href={start.href}>{start.label}</a>
				{#if !data.signedIn && start.href !== '/login'}<a class="btn big" href="/login">Sign in</a>{/if}
			</div>
		</section>
	</main>

	<footer class="foot wrap">
		<Logo size={30} />
		<nav aria-label="Footer">
			<a href={GITHUB} rel="noopener">GitHub</a>
			<a href="/api/docs">API</a>
			{#if data.explore}<a href="/explore">Public recipes</a>{/if}
		</nav>
		<p class="muted small">Open source under the AGPL-3.0. Food photography generated for this page.</p>
	</footer>
</div>

<style>
	.welcome { --gutter: clamp(16px, 5vw, 72px); --gap: clamp(72px, 9vw, 128px); overflow-x: clip; }
	.welcome img { height: auto; }
	.wrap { max-width: 1440px; margin-inline: auto; padding-inline: var(--gutter); }
	.plain { list-style: none; margin: 0; padding: 0; }
	section[id] { scroll-margin-top: 64px; }
	.stage { scroll-margin-top: 96px; }
	h2 { font-size: clamp(30px, 3.6vw, 50px); line-height: 1.1; letter-spacing: -0.015em; text-wrap: balance; }
	h3 { font-size: 22px; }
	.split { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 28px clamp(32px, 7vw, 112px); align-items: start; }
	.copy { display: grid; gap: 20px; justify-items: start; }
	.copy p, .split > p, .lede { font-size: 17px; line-height: 1.65; max-width: 56ch; color: var(--ink-2); text-wrap: pretty; }
	b { font-weight: 600; }
	/* The photos carry a sliver of their old background at the rim: crop just inside it. */
	.plate { display: block; }
	.plate img { width: 100%; height: 100%; transform: scale(1.045); }

	/* Nav */
	.nav { position: sticky; top: 0; z-index: 20; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 16px;
		padding: 11px var(--gutter); background: var(--bg); border-bottom: 1px solid var(--line); }
	.home { justify-self: start; margin-left: -8px; /* the ladle is drawn inset in its box */ text-decoration: none; color: var(--text); }
	.nav nav { display: flex; gap: clamp(14px, 2.2vw, 30px); }
	.nav nav a, .foot nav a { font-family: var(--serif); font-size: 16px; padding-block: 8px; text-decoration: underline transparent; text-underline-offset: 5px; transition: text-decoration-color 0.2s; }
	.nav nav a:hover, .foot nav a:hover { text-decoration-color: var(--ember); }
	.actions { justify-self: end; display: flex; gap: 6px; }
	.actions .btn { white-space: nowrap; min-height: 40px; }
	@media (max-width: 900px) { .nav { grid-template-columns: 1fr auto; } .nav nav { display: none; } }
	/* The main way in is right below on a phone, so the bar keeps the one for people coming back. */
	@media (max-width: 480px) { .actions .ghost + .solid { display: none; } .actions .ghost { border-color: var(--line-strong); } }

	/* Hero: the headline, then the recipe itself, with the plate set down over the top edge of the sheet */
	.hero { padding-top: clamp(32px, 4.4vw, 60px); display: grid; grid-template-columns: 1fr auto; gap: 0 32px; align-items: center; }
	h1 { grid-column: 1 / -1; font-size: clamp(46px, 8.1vw, 124px); line-height: 1; font-weight: 400; letter-spacing: -0.03em; text-wrap: balance; }
	.lede { max-width: 42ch; margin-top: clamp(16px, 2vw, 26px); }
	.cta { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
	.btn.big { min-height: 52px; padding: 0 24px; font-size: 17px; }
	.browse { flex-basis: 100%; font-size: 14px; padding-block: 6px; text-underline-offset: 4px; }
	.sheet { grid-column: 1 / -1; margin-top: clamp(28px, 3vw, 44px); background: var(--surface); border-radius: var(--r-lg); box-shadow: var(--shadow);
		display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.28fr) minmax(0, 1fr); gap: clamp(24px, 3vw, 44px); padding: clamp(22px, 2.8vw, 40px); }
	.sheet h2 { font-size: 27px; }
	.sheet-plate { grid-column: 2; grid-row: 1 / 3; align-self: start; margin-top: clamp(-150px, -9vw, -90px); animation: set-down 1.1s var(--ease); }
	@keyframes set-down { from { opacity: 0; transform: translateY(-26px) rotate(-16deg) scale(1.05); } }
	.sheet-cook { grid-column: 2; grid-row: 2; align-self: end; display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 14px; }
	.ings { grid-column: 1; grid-row: 1 / 3; }
	.method { grid-column: 3; grid-row: 1 / 3; }
	.controls { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0 10px; }
	.stepper, .units { display: flex; align-items: center; border: 1px solid var(--line-strong); border-radius: 10px; padding: 2px; }
	.stepper button { width: 38px; height: 38px; display: grid; place-items: center; border: 0; background: none; border-radius: 8px; cursor: pointer; }
	.stepper button:hover, .units button:hover { background: color-mix(in srgb, var(--text) 7%, transparent); }
	.stepper button:disabled { opacity: 0.35; pointer-events: none; }
	.stepper span { font-size: 14px; min-width: 82px; text-align: center; font-variant-numeric: tabular-nums; }
	.units button { height: 38px; padding: 0 12px; border: 0; background: none; border-radius: 8px; font-size: 14px; cursor: pointer; }
	.units button[aria-pressed='true'] { background: var(--text); color: var(--surface); }
	.leader { font-family: var(--serif); font-size: 16px; }
	.leader .dots { min-width: 20px; }
	.ings .leader { padding: 7px 0; }
	.method ol { display: grid; gap: 18px; margin-top: 16px; }
	.method li { display: grid; grid-template-columns: 30px 1fr; gap: 8px; }
	.num { font-size: 30px; line-height: 1; color: var(--muted); }
	.method p { font-family: var(--serif); font-size: 16px; line-height: 1.5; }
	.timer { margin-top: 8px; font-size: 13px; transition: background 0.2s var(--ease), color 0.2s; }
	.timer:hover { background: var(--text); color: var(--surface); }

	/* Import: the library runs on beneath the cook band */
	.import { padding-top: var(--gap); }
	.sources .leader { padding: 10px 0; }
	.how { font-family: var(--sans); font-size: 14px; color: var(--muted); text-align: right; }
	.shot { margin: clamp(44px, 5vw, 72px) auto 0; max-width: 1120px; aspect-ratio: 1200 / 690; overflow: hidden; border-radius: var(--r-lg) var(--r-lg) 0 0; border: 1px solid var(--line); border-bottom: 0; }
	.shot img { width: 100%; }

	/* Cook: the one dark band, in both themes */
	.cook { --text: #f6ead9; --surface: #120e0c; --muted: #b9a998; --ink-2: #e3d3c0; --line: rgba(246, 234, 217, 0.16); --line-strong: rgba(246, 234, 217, 0.5);
		background: #120e0c; color: var(--text); display: grid; grid-template-columns: minmax(0, 36fr) minmax(0, 64fr); }
	.welcome .stove { width: 100%; height: 100%; object-fit: cover; }
	.cook-body { display: grid; align-content: center; gap: clamp(36px, 4vw, 60px); padding: clamp(56px, 7vw, 104px) var(--gutter) clamp(56px, 7vw, 104px) clamp(24px, 5vw, 80px); max-width: 960px; }
	.stage { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: clamp(24px, 4vw, 56px); align-items: center; }
	.dial { position: relative; aspect-ratio: 1; }
	.dial svg { position: absolute; inset: 0; }
	.dial circle { fill: none; stroke-linecap: round; }
	.track { stroke: var(--line); stroke-width: 1; }
	.fill { stroke: var(--ember); stroke-width: 2; transition: stroke-dasharray 0.4s var(--ease); }
	.dial .plate { position: absolute; inset: 9%; }
	.now { display: grid; gap: 18px; justify-items: start; }
	.clock { font-size: clamp(52px, 5.4vw, 80px); line-height: 1; letter-spacing: 0.02em; font-variant-numeric: tabular-nums; }
	/* Room for the longest step, so the buttons stay put under a thumb. */
	.step { display: grid; align-content: start; gap: 8px; min-height: 142px; }
	.of { font-size: 14px; color: var(--muted); }
	.text { font-family: var(--serif); font-size: 20px; line-height: 1.45; }
	.uses { display: flex; flex-wrap: wrap; gap: 6px; }
	.uses li { font-size: 13px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--line); }
	.keys { display: grid; grid-template-columns: 52px minmax(0, 220px) 52px; gap: 10px; width: 100%; }
	.round { width: 52px; height: 52px; display: grid; place-items: center; border: 1px solid var(--line-strong); border-radius: 50%; background: none; cursor: pointer; transition: background 0.2s var(--ease); }
	.round:hover { background: color-mix(in srgb, var(--text) 10%, transparent); }
	.round:disabled { opacity: 0.3; pointer-events: none; }
	.running { min-height: 34px; display: flex; flex-wrap: wrap; gap: 8px; font-variant-numeric: tabular-nums; }

	/* Plan & shop */
	.plan { padding-top: var(--gap); }
	.plan .split { align-items: end; }
	.week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); margin-top: clamp(36px, 4vw, 56px); border-block: 1px solid var(--line-strong); }
	.week li { display: grid; grid-template-rows: auto auto 1fr; gap: 14px; padding: 14px clamp(8px, 1vw, 16px) 22px; border-left: 1px solid var(--line); }
	.week li:first-child { border-left: 0; }
	.day { font-size: 14px; color: var(--muted); }
	.week .plate { box-shadow: 0 8px 18px rgba(40, 22, 10, 0.24); }
	/* An empty plate, for the days without a recipe */
	.bare { display: block; aspect-ratio: 1; border-radius: 50%; border: 1px solid var(--line-strong); opacity: 0.5; padding: 14%; }
	.bare::after { content: ''; display: block; height: 100%; border-radius: 50%; border: 1px solid var(--line-strong); }
	.dish { font-family: var(--serif); font-size: 17px; line-height: 1.3; }
	.open .dish { color: var(--muted); font-style: italic; }
	.list { margin-top: clamp(28px, 3vw, 44px); padding: clamp(22px, 2.8vw, 40px); }
	.list-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 16px; }
	.aisles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 24px clamp(20px, 3vw, 44px); margin-top: 22px; }
	h4 { display: flex; align-items: center; gap: 8px; font: 600 14px/1.5 var(--sans); letter-spacing: 0; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
	.swatch { width: 10px; height: 10px; margin-inline: 4px; border-radius: 3px; }
	label.leader { min-height: 44px; align-items: center; padding: 6px 0; font-size: 15px; line-height: 1.25; cursor: pointer; }
	label .dots { min-width: 8px; transform: translateY(5px); }
	label input { appearance: none; width: 18px; height: 18px; margin: 0; flex: none; border: 1px solid var(--line-strong); border-radius: 5px; display: grid; place-items: center; cursor: pointer; }
	label input:checked { background: var(--text); border-color: var(--text); }
	label input:checked::after { content: ''; width: 5px; height: 9px; border: solid var(--surface); border-width: 0 2px 2px 0; transform: translateY(-1px) rotate(45deg); }
	label input:checked ~ .what, label input:checked ~ .amt { text-decoration: line-through; color: var(--muted); }
	.left-off { margin-top: 22px; font-size: 14px; max-width: 78ch; }

	/* Pantry */
	.pantry { padding-block: var(--gap); }
	.welcome .market { width: 100%; aspect-ratio: 1344 / 620; object-fit: cover; border-radius: var(--r-lg); margin-bottom: clamp(32px, 4vw, 56px); }
	.rank li { display: grid; grid-template-columns: 64px 1fr; gap: 18px; align-items: center; padding-block: 12px; border-top: 1px solid var(--line); }
	.rank li:first-child { border-top: 0; padding-top: 0; }
	.rank .plate { box-shadow: 0 3px 8px rgba(40, 22, 10, 0.22); }
	.rank .dish { font-size: 19px; }
	.rank .muted { font-size: 14px; }

	/* Self-host */
	.host { background: var(--paper); border-block: 1px solid var(--line); padding-block: var(--gap); }
	code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.88em; }
	.run { min-width: 0; }
	.terminal { position: relative; background: #120e0c; color: #f6ead9; border-radius: var(--r); --text: #f6ead9; --line-strong: rgba(246, 234, 217, 0.5); }
	.terminal pre { margin: 0; padding: 24px 26px; font-size: 15px; line-height: 1.75; overflow-x: auto; }
	.terminal .btn { position: absolute; top: 14px; right: 14px; min-width: 76px; background: #120e0c; }
	.terminal .btn:hover { background: #2b231f; }
	.facts { margin: 22px 0 0; }
	.facts .leader { padding: 9px 0; }
	.facts dt { flex: 1; display: flex; align-items: baseline; gap: 8px; }
	.facts dd { margin: 0; font-family: var(--sans); font-size: 14px; color: var(--muted); text-align: right; }

	.closing { padding-block: clamp(56px, 7vw, 100px); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px; }
	.foot { border-top: 1px solid var(--line); padding-block: 24px 32px; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 32px; }
	.foot nav { display: flex; gap: 20px; }
	.foot p { margin-left: auto; }

	/* Less room between the intro and the buttons: the plate stays clear of both */
	@media (max-width: 1380px) { .sheet { margin-top: 64px; } .sheet-plate { margin-top: -80px; } }
	@media (max-width: 1100px) {
		.sheet { grid-template-columns: 1fr 1fr; }
		.sheet-plate { grid-column: 1 / -1; width: min(100%, 460px); justify-self: center; margin-top: -70px; grid-row: auto; }
		.sheet-cook { grid-column: 1 / -1; grid-row: auto; }
		.ings, .method { grid-row: 3; }
		.method { grid-column: 2; }
		.aisles { grid-template-columns: 1fr 1fr; }
		.cook { grid-template-columns: 1fr; }
		.welcome .stove { height: clamp(260px, 44vw, 460px); object-position: 50% 42%; }
		.cook-body { padding-inline: var(--gutter); }
	}
	@media (max-width: 900px) {
		.split { grid-template-columns: 1fr; }
		.hero { grid-template-columns: 1fr; }
		.hero .cta { margin-top: 22px; }
		.sheet { margin-top: 92px; }
		.shot { aspect-ratio: 1; }
		.shot img { width: 170%; max-width: none; }
	}
	@media (max-width: 760px) {
		/* The week turns into the plan's day-by-day list */
		.week { grid-template-columns: 1fr; }
		.week li { grid-template-columns: 34px 56px 1fr; grid-template-rows: auto; align-items: center; padding: 10px 0; border-left: 0; border-top: 1px solid var(--line); }
		.week li:first-child { border-top: 0; }
	}
	@media (max-width: 640px) {
		.sheet { grid-template-columns: minmax(0, 1fr); }
		.sheet-plate, .sheet-cook, .ings, .method { grid-column: 1; grid-row: auto; }
		.cta { gap: 8px; }
		.cta .btn.big { padding: 0 15px; }
		.sheet-plate { width: min(82%, 340px); }
		.aisles { grid-template-columns: 1fr; }
		.stage { grid-template-columns: 1fr; }
		.dial { width: min(100%, 300px); justify-self: center; }
		.now { justify-items: center; text-align: center; }
		.uses, .running { justify-content: center; }
		.step { justify-items: center; }
		.keys { grid-template-columns: 52px 1fr 52px; }
		.welcome .market { aspect-ratio: 4 / 3; }
		.terminal pre { font-size: 13px; padding: 20px; }
		.terminal .btn { position: static; margin: 0 20px 20px; }
		.foot p { margin-left: 0; }
		/* Long pairs stack instead of squeezing both sides */
		.sources .leader, .facts .leader { display: grid; gap: 2px; border-bottom: 1px solid var(--line); }
		.sources .dots, .facts .dots { display: none; }
		.how, .facts dd { text-align: left; }
	}
</style>
