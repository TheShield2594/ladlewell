<script lang="ts">
	import CookbookForm from '$lib/components/CookbookForm.svelte';
	import { t } from '$lib/i18n';
	let { data, form } = $props();
</script>

<svelte:head><title>{t('New cookbook')} · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:20px;max-width:860px">
	<a class="small muted back-link" href="/cookbooks">← {t('Cookbooks')}</a>
	<h1>{t('New cookbook')}</h1>
	{#if form?.error}<p class="err small" role="alert">{form.error}</p>{/if}
	<CookbookForm terms={data.terms} submit={t('Make cookbook')} households={data.households} household={data.households.length ? data.user?.householdId : ''} explore={data.explore} />
</div>
