<script lang="ts">
	import { t } from '$lib/i18n';
	import Logo from '$lib/components/Logo.svelte';
	let { children } = $props();
</script>

<main id="main" class="auth">
	<div class="panel card">
		<div class="brand"><Logo size={44} /></div>
		{@render children()}
	</div>
	<p class="foot muted small"><a href="/welcome">{t('Your recipes, kept well.')}</a></p>
</main>

<style>
	.auth { min-height: 100dvh; display: grid; place-content: center; padding: 24px; gap: 18px; justify-items: center;
		background: radial-gradient(ellipse at 50% 30%, var(--cream), var(--blush) 70%); }
	.panel { width: min(420px, 92vw); padding: 36px 32px 32px; display: grid; gap: 22px; }
	.brand { display: flex; justify-content: center; }
	.foot a { text-decoration: none; }
	.foot a:hover { text-decoration: underline; }
</style>
