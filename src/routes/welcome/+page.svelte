<script lang="ts">
	import { onMount } from 'svelte';
	import Logo from '$lib/components/Logo.svelte';
	let { data } = $props();

	// The way in that fits this server: setting it up, signing up, or signing in.
	const start = $derived(
		data.signedIn ? { href: '/', label: 'Open your kitchen' }
		: data.firstRun ? { href: '/setup', label: 'Set up your kitchen' }
		: data.allowSignup ? { href: '/register', label: 'Create an account' }
		: { href: '/login', label: 'Sign in' }
	);

	const sources = ['Any recipe website', 'Mealie', 'Paprika', 'Tandoor', 'Nextcloud Cookbook', 'A cookbook photo', 'Copy Me That', 'Recipe Keeper', 'Plan to Eat', 'Pasted text', 'Chowdown', 'schema.org JSON'];

	const week = [
		{ d: 'Mon', dish: 'Saffron chicken broth' },
		{ d: 'Tue', dish: 'Burrata & heirloom tomatoes' },
		{ d: 'Wed', dish: 'Eating out', note: true },
		{ d: 'Thu', dish: 'Beef ragù pappardelle' },
		{ d: 'Fri', dish: '#pizza', note: true },
		{ d: 'Sat', dish: 'Lemon olive oil cake' },
		{ d: 'Sun', dish: '—', note: true }
	];

	const aisles = [
		{ name: 'Produce', color: '#6f7d5c', items: [['Heirloom tomatoes', '600 g'], ['Basil', '1 bunch'], ['Lemons', '3']] },
		{ name: 'Dairy', color: '#c9a227', items: [['Burrata', '2'], ['Crème fraîche', '200 ml']] },
		{ name: 'Butcher', color: '#a63a2b', items: [['Beef chuck', '1.2 kg']] }
	];

	const canMake = [
		{ dish: 'Saffron chicken broth', have: 9, of: 9 },
		{ dish: 'Beef ragù pappardelle', have: 11, of: 12 },
		{ dish: 'Lemon olive oil cake', have: 7, of: 8 },
		{ dish: 'Burrata & heirloom tomatoes', have: 3, of: 6 }
	];

	// Cook mode's countdown, ticking for real so the ring means something.
	const TOTAL = 30 * 60;
	let left = $state(19 * 60 + 36);
	const clock = $derived(`${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`);
	const ring = 2 * Math.PI * 47;

	let root = $state<HTMLElement>();
	let scrolled = $state(false);

	onMount(() => {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const tick = setInterval(() => (left = left <= 1 ? TOTAL : left - 1), 1000);

		const seen = new IntersectionObserver(
			(entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), seen.unobserve(e.target))),
			{ rootMargin: '0px 0px -12% 0px' }
		);
		root!.querySelectorAll('.reveal').forEach((el) => seen.observe(el));

		// One scroll value drives the turning plates and the drifting gallery.
		let raf = 0;
		const onScroll = () => {
			scrolled = scrollY > 24;
			if (reduce || raf) return;
			raf = requestAnimationFrame(() => {
				raf = 0;
				root!.style.setProperty('--scroll', String(scrollY));
				const g = root!.querySelector<HTMLElement>('.gallery');
				if (g) {
					const r = g.getBoundingClientRect();
					root!.style.setProperty('--g', String(Math.max(0, Math.min(1, 1 - r.bottom / (innerHeight + r.height)))));
				}
			});
		};
		addEventListener('scroll', onScroll, { passive: true });
		onScroll();
		return () => {
			clearInterval(tick);
			seen.disconnect();
			removeEventListener('scroll', onScroll);
			cancelAnimationFrame(raf);
		};
	});
</script>

<svelte:head>
	<title>Ladlewell · Your recipes, kept well.</title>
	<meta name="description" content="A calm, self-hosted recipe keeper, cook-along timer, meal planner, shopping list and pantry. Import from anywhere, cook one step at a time, and keep it all on your own server." />
	<meta property="og:title" content="Ladlewell · Your recipes, kept well." />
	<meta property="og:description" content="A calm, self-hosted recipe keeper, cook-along timer, meal planner, shopping list and pantry." />
	<meta property="og:image" content="/welcome/plate-broth.webp" />
	<link rel="preload" as="image" href="/welcome/plate-broth.webp" />
</svelte:head>

<div class="welcome" lang="en" bind:this={root}>
	<header class="nav" class:scrolled>
		<a href="/welcome" class="home" aria-label="Ladlewell home"><Logo size={34} /></a>
		<nav aria-label="Sections">
			<a href="#keep">Keep</a>
			<a href="#cook">Cook</a>
			<a href="#plan">Plan &amp; shop</a>
			<a href="#yours">Self-host</a>
		</nav>
		<div class="row actions">
			{#if !data.signedIn && start.href !== '/login'}<a class="btn ghost sm" href="/login">Sign in</a>{/if}
			<a class="btn solid sm" href={start.href}>{start.label}</a>
		</div>
	</header>

	<!-- Hero -->
	<section class="hero">
		<div class="hero-copy">
			<p class="eyebrow rise" style="--d:0">Recipe keeper · Cook-along · Meal planner · Pantry</p>
			<h1 class="headline">
				<span class="line"><span class="rise" style="--d:1">Your recipes,</span></span>
				<span class="line"><em class="rise" style="--d:2">kept well</em></span>
			</h1>
			<p class="lede rise" style="--d:3">
				A calm home for every recipe you love. Bring them in from anywhere, cook them one step at a time,
				plan the week and shop it in one tap. Everything stays on a server you own.
			</p>
			<div class="row cta rise" style="--d:4">
				<a class="btn solid caps big" href={start.href}>{start.label}</a>
				<a class="btn caps big" href="#yours">Run your own</a>
			</div>
			{#if data.explore}<p class="small muted rise" style="--d:5"><a href="/explore">Browse the public recipes →</a></p>{/if}
		</div>

		<div class="hero-art" aria-hidden="true">
			<div class="halo"></div>
			<svg class="heat" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" pathLength="100" /></svg>
			<img class="hero-plate spin" src="/welcome/plate-broth.webp" alt="" width="720" height="720" fetchpriority="high" />
			<span class="chip tag t1">◷ 35m</span>
			<span class="chip tag t2">Serves 4</span>
			<span class="chip tag t3">★ 5</span>
		</div>
	</section>

	<!-- Where recipes come from -->
	<div class="marquee">
		<p class="visually-hidden">Imports from {sources.join(', ')}.</p>
		<div class="track" aria-hidden="true">
			{#each [0, 1] as _}
				<span class="set">{#each sources as s}<span>{s}</span><i>✺</i>{/each}</span>
			{/each}
		</div>
	</div>

	<!-- Manifesto -->
	<section class="manifesto reveal">
		<p class="display big-quote">
			Not another feed. Not another app selling your weeknights.
			<em>Just your kitchen,</em> remembered properly.
		</p>
	</section>

	<!-- I. Keep -->
	<section class="chapter" id="keep">
		<div class="chapter-head reveal">
			<span class="numeral display">I.</span>
			<p class="eyebrow">Keep</p>
			<h2>Every recipe,<br /><em>from every corner.</em></h2>
			<p class="muted body">
				Paste a link and the recipe arrives tidy: no life story, no pop-ups. Snap a cookbook page, paste text,
				or bring your whole library over from Mealie, Paprika and more. Ingredients are understood as amount,
				unit and food, so a recipe scales cleanly and lands on your list properly.
			</p>
			<ul class="leaders">
				<li class="leader"><span>Import from a link or a photo</span><span class="dots"></span><span class="amt">seconds</span></li>
				<li class="leader"><span>Scale, and switch metric / US</span><span class="dots"></span><span class="amt">one tap</span></li>
				<li class="leader"><span>Sub-recipes, notes, nutrition</span><span class="dots"></span><span class="amt">built in</span></li>
				<li class="leader"><span>Cookbooks that fill themselves</span><span class="dots"></span><span class="amt">always</span></li>
			</ul>
		</div>
		<div class="keep-art reveal">
			<figure class="shot main"><img src="/welcome/shot-home.webp" alt="The recipe library, with tonight's dinner and the week ahead" width="1200" height="1125" loading="lazy" /></figure>
			<figure class="shot inset"><img src="/welcome/shot-import.webp" alt="The import page: from a website, a cookbook page, text or another app" width="1200" height="794" loading="lazy" /></figure>
		</div>
	</section>

	<!-- II. Cook -->
	<section class="cook" id="cook">
		<div class="cook-inner">
			<div class="cook-copy reveal">
				<span class="numeral display">II.</span>
				<p class="eyebrow">Cook</p>
				<h2>One step at a time,<br /><em>with the heat on.</em></h2>
				<p class="body">
					Cook mode fills the screen with just the step in front of you. Timers are picked up from the
					text, “simmer for 20 minutes”, and several can run at once. A chime, a buzz and a
					notification tell you when. The screen stays awake, and a swipe moves you on.
				</p>
				<ul class="ticks">
					<li>Timers read straight from the method</li>
					<li>The step’s own ingredients, highlighted</li>
					<li>“I made this”, with a photo and a note for next time</li>
				</ul>
			</div>
			<div class="cook-demo reveal" aria-hidden="true">
				<div class="dial">
					<svg viewBox="0 0 100 100">
						<circle class="track" cx="50" cy="50" r="47" />
						<circle class="fill" cx="50" cy="50" r="47" style="stroke-dasharray:{ring};stroke-dashoffset:{ring * (left / TOTAL)}" />
					</svg>
					<img src="/welcome/plate-ragu.webp" alt="" width="720" height="720" loading="lazy" />
				</div>
				<p class="count display">{clock}</p>
				<p class="step serif">Step 4 of 7 · <em>Simmer the ragù, lid ajar</em></p>
			</div>
			<figure class="phone reveal"><img src="/welcome/shot-cook-phone.webp" alt="Cook mode on a phone" width="420" height="909" loading="lazy" /></figure>
		</div>
		<img class="cook-bg" src="/welcome/stove.webp" alt="" loading="lazy" />
	</section>

	<!-- III. Plan & shop -->
	<section class="chapter" id="plan">
		<div class="chapter-head reveal">
			<span class="numeral display">III.</span>
			<p class="eyebrow">Plan &amp; shop</p>
			<h2>The week, decided.<br /><em>The list, written.</em></h2>
			<p class="muted body">
				Drag dinners between days, set gentle rules (Friday is pizza), or let <em>Surprise me</em> pick
				something you haven’t made in a while. Then <em>Shop for the week</em> builds one list, merged across
				recipes, sorted in your store’s aisle order, and anything already in the pantry is left off.
			</p>
		</div>
		<div class="plan-art">
			<ol class="week reveal">
				{#each week as w, i}
					<li class="day" class:today={i === 0} class:note={w.note} style="--i:{i}"><span class="eyebrow">{i === 0 ? 'Today' : w.d}</span><span class="serif">{w.dish}</span></li>
				{/each}
			</ol>
			<div class="list card reveal">
				<div class="spread"><h3>Shopping</h3><span class="small muted">From 4 recipes</span></div>
				{#each aisles as a}
					<p class="aisle"><span class="swatch" style="background:{a.color}"></span>{a.name}</p>
					<ul>
						{#each a.items as [item, amt], j}
							<li class="leader" class:done={a.name === 'Produce' && j === 1}><span class="box"></span><span>{item}</span><span class="dots"></span><span class="amt">{amt}</span></li>
						{/each}
					</ul>
				{/each}
				<p class="small muted offline">Works offline in the shop. Syncs when you’re back.</p>
			</div>
		</div>
	</section>

	<!-- IV. Pantry -->
	<section class="chapter pantry" id="pantry">
		<div class="pantry-img reveal"><img src="/welcome/market.webp" alt="Carrots, lemons, eggs, flour, garlic, rosemary and parmesan laid out on linen" width="1344" height="752" loading="lazy" /></div>
		<div class="chapter-head reveal">
			<span class="numeral display">IV.</span>
			<p class="eyebrow">Pantry</p>
			<h2>What can I make<br /><em>with what I’ve got?</em></h2>
			<p class="muted body">
				Track what’s on the shelf, when it’s best by, and what’s running low. Put the shopping away in a tap,
				let “I made this” take out what you used, and ask Ladlewell what tonight could be.
			</p>
			<ol class="rank">
				{#each canMake as r}
					<li><span class="serif">{r.dish}</span><span class="bar"><span style="width:{(r.have / r.of) * 100}%"></span></span><span class="small muted amt">{r.have}/{r.of}</span></li>
				{/each}
			</ol>
		</div>
	</section>

	<!-- Gallery -->
	<section class="gallery" aria-label="Plates">
		<p class="display gallery-word" aria-hidden="true">Breakfast · Lunch · Dinner · Dessert ·</p>
		<div class="plates" aria-hidden="true">
			{#each ['broth', 'burrata', 'ragu', 'cake', 'broth', 'burrata'] as p, i}
				<img src="/welcome/plate-{p}.webp" alt="" width="720" height="720" loading="lazy" style="--i:{i}" />
			{/each}
		</div>
	</section>

	<!-- V. Yours -->
	<section class="chapter yours" id="yours">
		<div class="chapter-head reveal">
			<span class="numeral display">V.</span>
			<p class="eyebrow">Yours</p>
			<h2>On your server.<br /><em>Under your roof.</em></h2>
			<p class="muted body">
				Ladlewell is open source and self-hosted: one container, one SQLite file, your photos in a folder you
				can back up. Share it with your household, or several. No ads, no feed, nobody else’s algorithm.
			</p>
			<div class="row"><a class="btn caps" href="https://github.com/TheShield2594/ladlewell" rel="noopener">View on GitHub</a></div>
		</div>
		<div class="yours-art reveal">
			<pre class="terminal" aria-label="Run Ladlewell with Docker"><span class="muted">$</span> docker run -d --name ladlewell \
    -p 3000:3000 -v ladlewell-data:/data \
    -e ORIGIN=http://localhost:3000 \
    ghcr.io/theshield2594/ladlewell:latest</pre>
			<dl class="facts">
				<div><dt class="display">16</dt><dd>languages, chosen per person</dd></div>
				<div><dt class="display">1</dt><dd>container, amd64 and arm64</dd></div>
				<div><dt class="display">0</dt><dd>accounts with anyone but you</dd></div>
				<div><dt class="display">∞</dt><dd>households on one server</dd></div>
			</dl>
			<p class="small muted">Serving it from another address? Set <code>ORIGIN</code> to that address. Sign in with a password, OpenID Connect or LDAP. Scheduled backups, a REST API, webhooks, and an optional AI helper you bring yourself.</p>
		</div>
	</section>

	<!-- Closing -->
	<section class="closing reveal">
		<img class="closing-plate spin" src="/welcome/plate-cake.webp" alt="" width="720" height="720" loading="lazy" />
		<h2 class="headline small-h">Dinner’s at seven.<br /><em>The recipe’s right here.</em></h2>
		<div class="row cta">
			<a class="btn solid caps big" href={start.href}>{start.label}</a>
			{#if !data.signedIn && start.href !== '/login'}<a class="btn caps big" href="/login">Sign in</a>{/if}
		</div>
	</section>

	<footer class="foot">
		<div class="foot-mark"><Logo size={40} /><p class="muted small">A calm, self-hosted recipe keeper.</p></div>
		<nav aria-label="Footer" class="foot-links">
			<a href="#keep">Keep</a><a href="#cook">Cook</a><a href="#plan">Plan &amp; shop</a><a href="#pantry">Pantry</a><a href="#yours">Self-host</a>
			<a href="https://github.com/TheShield2594/ladlewell" rel="noopener">GitHub</a>
			{#if data.explore}<a href="/explore">Public recipes</a>{/if}
		</nav>
		<p class="foot-word display" aria-hidden="true">Ladlewell</p>
		<p class="small muted legal">Open source under the AGPL-3.0 · Food photography generated for this page.</p>
	</footer>
</div>

<style>
	.welcome { --scroll: 0; --g: 0; overflow-x: clip; background: var(--bg); }
	.welcome img { height: auto; }
	.welcome h2 { font-size: clamp(34px, 5vw, 64px); line-height: 1.04; letter-spacing: -0.02em; }
	.welcome em { font-style: italic; }
	.body { font-size: 17px; line-height: 1.65; max-width: 52ch; }

	/* Nav */
	.nav { position: fixed; inset: 0 0 auto; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 16px;
		padding: 18px clamp(16px, 4vw, 48px); transition: background 0.3s var(--ease), box-shadow 0.3s, padding 0.3s; }
	.nav.scrolled { background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
		box-shadow: 0 1px 0 var(--line); padding-block: 10px; }
	.home { text-decoration: none; color: var(--text); }
	.nav nav { display: flex; gap: clamp(14px, 2.4vw, 30px); }
	.nav nav a { font-family: var(--serif); text-decoration: none; font-size: 16px; position: relative; }
	.nav nav a::after { content: ''; position: absolute; left: 0; right: 0; bottom: -3px; height: 1px; background: currentColor; transform: scaleX(0); transform-origin: right; transition: transform 0.35s var(--ease); }
	.nav nav a:hover::after { transform: scaleX(1); transform-origin: left; }
	.actions { flex-wrap: nowrap; }
	.actions .btn { white-space: nowrap; }
	@media (max-width: 520px) { .actions .ghost { display: none; } }
	@media (max-width: 860px) { .nav nav { display: none; } }

	/* Hero */
	.hero { min-height: 100svh; display: grid; grid-template-columns: 1.05fr 1fr; align-items: center; gap: clamp(24px, 4vw, 64px);
		padding: 120px clamp(16px, 5vw, 72px) 64px; position: relative;
		background: radial-gradient(ellipse 70% 60% at 72% 48%, var(--cream), transparent 70%); }
	.hero-copy { display: grid; gap: 26px; position: relative; z-index: 2; }
	.headline { font-size: clamp(56px, 9.2vw, 148px); line-height: 0.92; letter-spacing: -0.035em; font-weight: 400; }
	.headline .line { display: block; overflow: hidden; padding-bottom: 0.06em; }
	.headline .line > * { display: inline-block; }
	.headline em { color: var(--text); font-weight: 400; }
	.headline em::after { content: '.'; color: var(--ember); margin-left: 0.02em; }
	.lede { font-size: clamp(17px, 1.5vw, 20px); line-height: 1.6; max-width: 46ch; color: var(--ink-2); }
	.btn.big { min-height: 54px; padding: 0 26px; font-size: 16px; border-radius: 12px; }
	.cta { gap: 12px; }

	.rise { animation: rise 1.1s var(--ease) both; animation-delay: calc(var(--d) * 0.09s + 0.1s); }
	.headline .rise { animation-name: rise-up; }
	@keyframes rise { from { opacity: 0; transform: translateY(18px); } }
	@keyframes rise-up { from { transform: translateY(105%); } }

	.hero-art { position: relative; aspect-ratio: 1; width: min(100%, 640px); justify-self: center; }
	.halo { position: absolute; inset: 8%; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--ember-soft) 45%, transparent), transparent 68%); filter: blur(20px); }
	.heat { position: absolute; inset: 3%; transform: rotate(-90deg); overflow: visible; }
	.heat circle { fill: none; stroke: var(--ember); stroke-width: 0.6; stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 100; animation: heat 2.6s 0.5s var(--ease) forwards; }
	@keyframes heat { to { stroke-dashoffset: 28; } }
	.hero-plate { position: absolute; inset: 10%; width: 80%; border-radius: 50%; box-shadow: var(--shadow-plate);
		animation: land 1.4s 0.2s var(--ease) both; }
	@keyframes land { from { opacity: 0; transform: scale(0.88) rotate(-20deg); } }
	.spin { rotate: calc(var(--scroll) * 0.06deg); }
	.tag { position: absolute; background: var(--surface); border-color: var(--line); box-shadow: var(--shadow); font-family: var(--serif); animation: rise 1s var(--ease) both; }
	.t1 { left: 2%; bottom: 18%; animation-delay: 1s; }
	.t2 { right: 4%; top: 12%; animation-delay: 1.15s; }
	.t3 { left: 38%; bottom: -2%; animation-delay: 1.3s; }

	@media (max-width: 900px) {
		.hero { grid-template-columns: 1fr; padding-top: 110px; text-align: left; }
		.hero-art { width: min(88vw, 480px); order: -1; margin-top: 8px; }
	}

	/* Marquee */
	.marquee { border-block: 1px solid var(--line); padding: 20px 0; overflow: hidden; background: var(--paper); }
	.marquee .track { display: flex; width: max-content; animation: slide 48s linear infinite; }
	.marquee:hover .track { animation-play-state: paused; }
	.set { display: flex; align-items: center; gap: 28px; padding-right: 28px; font-family: var(--display); font-size: clamp(24px, 3vw, 38px); white-space: nowrap; }
	.set i { font-style: normal; color: var(--ember); font-size: 0.6em; }
	@keyframes slide { to { transform: translateX(-50%); } }

	/* Reveal */
	.reveal { opacity: 0; transform: translateY(40px); transition: opacity 1s var(--ease), transform 1.1s var(--ease); }
	.reveal:global(.in) { opacity: 1; transform: none; }

	.manifesto { padding: clamp(90px, 14vw, 180px) clamp(16px, 8vw, 140px); text-align: center; }
	.big-quote { font-size: clamp(30px, 4.6vw, 64px); line-height: 1.12; max-width: 22ch; margin: 0 auto; }
	.big-quote em { font-family: var(--serif); color: var(--ember); }

	/* Chapters */
	.chapter { display: grid; grid-template-columns: 1fr 1.1fr; gap: clamp(32px, 6vw, 96px); align-items: start;
		padding: clamp(64px, 9vw, 130px) clamp(16px, 5vw, 72px); max-width: 1440px; margin: 0 auto; }
	.chapter-head { display: grid; gap: 22px; position: sticky; top: 110px; }
	.numeral { font-size: clamp(64px, 8vw, 120px); line-height: 0.8; color: var(--ember); opacity: 0.9; }
	.leaders { list-style: none; padding: 0; margin: 8px 0 0; max-width: 520px; }
	.leaders .leader { font-family: var(--serif); font-size: 17px; }
	.leaders .amt { font-family: var(--sans); font-size: 14px; color: var(--muted); }
	@media (max-width: 900px) {
		.chapter { grid-template-columns: 1fr; }
		.chapter-head { position: static; }
	}

	.keep-art { position: relative; padding-bottom: 18%; }
	.shot { margin: 0; border-radius: var(--r-lg); overflow: hidden; box-shadow: var(--shadow), 0 30px 60px -30px rgba(60, 35, 20, 0.35); background: var(--surface); }
	.shot img { width: 100%; height: auto; }
	.shot.main { width: 92%; margin-left: auto; }
	.shot.inset { position: absolute; left: 0; bottom: 0; width: 58%; rotate: -2deg; translate: 0 calc(var(--scroll) * -0.04px); }

	/* Cook: the one dark band */
	.cook { position: relative; color: #f6ead9; background: #120e0c; overflow: hidden; isolation: isolate; }
	.cook-bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.22; z-index: -1; filter: saturate(1.1); transform: scale(1.06); }
	.cook::after { content: ''; position: absolute; inset: 0; z-index: -1; background: radial-gradient(ellipse at 30% 50%, transparent, #120e0c 80%); }
	.cook-inner { display: grid; grid-template-columns: 1fr auto auto; gap: clamp(28px, 5vw, 72px); align-items: center;
		padding: clamp(80px, 11vw, 160px) clamp(16px, 5vw, 72px); max-width: 1440px; margin: 0 auto; }
	.cook-copy { display: grid; gap: 22px; }
	.cook .eyebrow { color: #b9a998; }
	.cook .body { color: #e3d3c0; }
	.ticks { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; font-family: var(--serif); font-size: 18px; }
	.ticks li::before { content: '—'; color: var(--ember); margin-right: 12px; }
	.cook-demo { display: grid; justify-items: center; gap: 10px; }
	.dial { position: relative; width: clamp(240px, 24vw, 340px); aspect-ratio: 1; }
	.dial svg { position: absolute; inset: 0; transform: rotate(-90deg); }
	.dial circle { fill: none; stroke-width: 2.2; }
	.dial .track { stroke: rgba(246, 234, 217, 0.12); }
	.dial .fill { stroke: var(--ember); stroke-linecap: round; transition: stroke-dashoffset 1s linear; }
	.dial img { position: absolute; inset: 9%; width: 82%; border-radius: 50%; box-shadow: 0 30px 60px rgba(0, 0, 0, 0.6); }
	.count { font-size: clamp(56px, 7vw, 96px); line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: 0.02em; }
	.step { color: #b9a998; font-size: 16px; }
	.phone { margin: 0; width: clamp(180px, 16vw, 240px); border-radius: 34px; overflow: hidden; border: 8px solid #2b231f;
		box-shadow: 0 40px 80px rgba(0, 0, 0, 0.55); rotate: 4deg; }
	@media (max-width: 1100px) { .cook-inner { grid-template-columns: 1fr 1fr; } .phone { display: none; } }
	@media (max-width: 760px) { .cook-inner { grid-template-columns: 1fr; } }

	/* Plan & shop */
	.plan-art { display: grid; gap: 28px; }
	.week { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
	.day { display: grid; align-content: start; gap: 6px; padding: 12px 10px; min-height: 120px; border: 1px solid var(--line); border-radius: var(--r);
		background: color-mix(in srgb, var(--surface) 55%, transparent); font-size: 14px; line-height: 1.3;
		transition: transform 0.6s var(--ease), opacity 0.6s; transition-delay: calc(var(--i) * 60ms); }
	.day > .serif { overflow-wrap: anywhere; hyphens: auto; }
	.day .eyebrow { font-size: 11px; }
	.day.today { border-color: var(--text); background: var(--surface); box-shadow: var(--shadow); }
	.day.note .serif { color: var(--muted); font-style: italic; }
	.week:not(:global(.in)) .day { opacity: 0; transform: translateY(16px); }
	@media (max-width: 640px) { .week { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
	.list { padding: 26px 28px; display: grid; gap: 4px; max-width: 520px; justify-self: end; width: 100%; rotate: -1.2deg; }
	.list ul { list-style: none; margin: 0; padding: 0; }
	.aisle { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--muted); }
	.swatch { width: 10px; height: 10px; border-radius: 3px; }
	.list .leader { padding: 7px 0; }
	.box { width: 16px; height: 16px; border: 1px solid var(--line-strong); border-radius: 5px; flex: none; align-self: center; }
	.done { color: var(--muted); }
	.done > span:nth-child(2) { text-decoration: line-through; }
	.done .box { background: var(--text); border-color: var(--text); }
	.offline { margin-top: 14px; }

	/* Pantry */
	.pantry { grid-template-columns: 1.1fr 1fr; align-items: center; }
	.pantry-img { border-radius: var(--r-lg); overflow: hidden; box-shadow: var(--shadow); }
	.pantry-img img { width: 100%; height: auto; transform: scale(1.04); }
	.rank { list-style: none; margin: 0; padding: 0; display: grid; gap: 14px; max-width: 520px; }
	.rank li { display: grid; grid-template-columns: 1fr 120px 40px; align-items: center; gap: 14px; }
	.bar { height: 4px; border-radius: 4px; background: var(--line); overflow: hidden; }
	.bar span { display: block; height: 100%; background: var(--ember); border-radius: 4px; }
	.rank .amt { text-align: right; font-variant-numeric: tabular-nums; }
	@media (max-width: 900px) { .pantry { grid-template-columns: 1fr; } .pantry .pantry-img { order: 1; } }
	@media (max-width: 520px) { .rank li { grid-template-columns: 1fr 64px 36px; gap: 10px; } }

	/* Gallery: the plates drift sideways as you pass */
	.gallery { padding: clamp(40px, 6vw, 80px) 0; overflow: hidden; border-block: 1px solid var(--line); background: var(--paper); }
	.gallery-word { font-size: clamp(60px, 11vw, 180px); white-space: nowrap; line-height: 1; color: transparent; -webkit-text-stroke: 1px var(--line-strong);
		translate: calc(var(--g) * -30%) 0; }
	.plates { display: flex; gap: clamp(20px, 3vw, 44px); margin-top: -0.4em; padding-left: 6vw; translate: calc(var(--g) * -28%) 0; }
	.plates img { width: clamp(180px, 22vw, 320px); border-radius: 50%; box-shadow: var(--shadow-plate); flex: none;
		rotate: calc(var(--g) * 140deg); }
	.plates img:nth-child(even) { rotate: calc(var(--g) * -140deg); margin-top: 60px; }

	/* Self-host */
	.yours { align-items: center; }
	.yours-art { display: grid; gap: 28px; }
	.terminal { margin: 0; padding: 26px 28px; border-radius: var(--r-lg); background: #120e0c; color: #f6ead9; font: 14px/1.7 ui-monospace, SFMono-Regular, Menlo, monospace; overflow-x: auto; box-shadow: var(--shadow); }
	.terminal .muted { color: var(--ember); }
	.facts { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1px; margin: 0; background: var(--line); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; }
	.facts div { background: var(--bg); padding: 22px 24px; display: grid; gap: 4px; }
	.facts dt { font-size: clamp(44px, 5vw, 64px); line-height: 1; }
	.facts dd { margin: 0; color: var(--muted); }

	/* Closing */
	.closing { display: grid; justify-items: center; text-align: center; gap: 34px; padding: clamp(90px, 12vw, 170px) 16px; position: relative;
		background: radial-gradient(ellipse 50% 60% at 50% 40%, var(--cream), transparent 70%); }
	.closing-plate { width: clamp(160px, 18vw, 240px); border-radius: 50%; box-shadow: var(--shadow-plate); }
	.small-h { font-size: clamp(44px, 7vw, 104px); }
	.small-h em::after { content: none; }

	/* Footer */
	.foot { padding: 64px clamp(16px, 5vw, 72px) 28px; border-top: 1px solid var(--line); display: grid; grid-template-columns: 1fr auto; gap: 28px 40px; }
	.foot-mark { display: grid; gap: 10px; }
	.foot-links { display: flex; flex-wrap: wrap; gap: 10px 24px; align-content: start; font-family: var(--serif); }
	.foot-links a { text-decoration: none; }
	.foot-links a:hover { text-decoration: underline; text-underline-offset: 4px; }
	.foot-word { grid-column: 1 / -1; font-size: clamp(80px, 21vw, 340px); line-height: 0.8; letter-spacing: -0.02em; text-align: center; color: color-mix(in srgb, var(--text) 9%, transparent); user-select: none; }
	.legal { grid-column: 1 / -1; }
	@media (max-width: 700px) { .foot { grid-template-columns: 1fr; } }

	@media (prefers-reduced-motion: reduce) {
		.reveal, .week:not(:global(.in)) .day { opacity: 1; transform: none; }
		.marquee .track { animation: none; }
		.heat circle { stroke-dashoffset: 28; }
	}
</style>
