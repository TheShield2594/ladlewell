<script lang="ts">
	import { page } from '$app/state';
	import { t } from '$lib/i18n';
	import { centerCurrent } from '$lib/center-current';
	let { data, children } = $props();
	const tabs = $derived([
		{ href: '/settings', label: t('You') },
		...(!data.user?.isAdmin && (data.user?.can.invite || data.user?.can.manageHousehold) ? [{ href: '/settings/household', label: t('Household') }] : []),
		...(data.user?.isAdmin
			? [
					{ href: '/settings/household', label: t('Household') },
					{ href: '/settings/site', label: t('Site') },
					{ href: '/settings/ai', label: t('AI') },
					{ href: '/settings/webhooks', label: t('Webhooks') },
					{ href: '/settings/backups', label: t('Backups') },
					{ href: '/settings/maintenance', label: t('Maintenance') }
				]
			: [])
	]);
</script>

<div class="page stack" style="gap:24px;max-width:820px">
	<h1>{t('Settings')}</h1>
	<nav class="subnav bleed" aria-label={t('Settings sections')} use:centerCurrent={page.url.pathname}>
		{#each tabs as tab}<a href={tab.href} class:on={page.url.pathname === tab.href} aria-current={page.url.pathname === tab.href ? 'page' : undefined}>{tab.label}</a>{/each}
	</nav>
	{@render children()}
</div>
