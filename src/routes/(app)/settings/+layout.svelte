<script lang="ts">
	import { page } from '$app/state';
	let { data, children } = $props();
	const tabs = $derived([
		{ href: '/settings', label: 'You' },
		...(data.user?.isAdmin
			? [
					{ href: '/settings/household', label: 'Household' },
					{ href: '/settings/site', label: 'Site' },
					{ href: '/settings/ai', label: 'AI' },
					{ href: '/settings/webhooks', label: 'Webhooks' },
					{ href: '/settings/backups', label: 'Backups' },
					{ href: '/settings/maintenance', label: 'Maintenance' }
				]
			: [])
	]);
</script>

<div class="page stack" style="gap:24px;max-width:820px">
	<h1>Settings</h1>
	<nav class="subnav" aria-label="Settings sections">
		{#each tabs as t}<a href={t.href} class:on={page.url.pathname === t.href} aria-current={page.url.pathname === t.href ? 'page' : undefined}>{t.label}</a>{/each}
	</nav>
	{@render children()}
</div>
