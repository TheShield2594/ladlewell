<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { t } from '$lib/i18n';
	import type { Asset } from '$lib/types';

	let { show, assets, canEdit, slug, assetError }: { show: boolean; assets: Asset[]; canEdit: boolean; slug: string; assetError?: string } = $props();
</script>

{#if show && (assets.length || canEdit)}
	<section class="stack assets" style="gap:8px">
		<h2>{t('Attachments')}</h2>
		{#if assets.length}
			<ul class="ings">
				{#each assets as a (a.id)}
					<li class="leader">
						<a href="/r/{slug}/assets/{a.id}?view" target="_blank" rel="noopener">{a.name}</a><span class="dots"></span>
						<span class="amt small">{a.size > 1e6 ? t('{n} MB', { n: (a.size / 1e6).toFixed(1) }) : t('{n} KB', { n: Math.ceil(a.size / 1e3) })}</span>
						<a class="icon-btn" href="/r/{slug}/assets/{a.id}" aria-label={t('Download {name}', { name: a.name })}><Icon name="download" size={15} /></a>
						{#if canEdit}<form method="POST" action="?/removeAsset" use:enhance={({ cancel }) => { if (!confirm(t('Remove {name}?', { name: a.name }))) cancel(); }}><input type="hidden" name="id" value={a.id} /><button class="icon-btn" aria-label={t('Remove {name}', { name: a.name })}><Icon name="x" size={14} /></button></form>{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if canEdit}
			<form method="POST" action="?/asset" enctype="multipart/form-data" use:enhance class="row attach">
				<input class="input" type="file" name="file" required aria-label={t('File to attach')} />
				<input class="input" name="name" placeholder={t('Name (optional)')} aria-label={t('Attachment name')} />
				<button class="btn sm">{t('Attach')}</button>
			</form>
			{#if assetError}<p class="small" style="color:var(--danger)" role="alert">{assetError}</p>{/if}
		{/if}
	</section>
{/if}

<style>
	/* Shared with the recipe page's ingredient list; scoped styles do not cross components, so the bases live here too. */
	.ings { list-style: none; margin: 0; padding: 0; }
	.ings li { border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent); }
	.leader { cursor: pointer; font-family: var(--serif); font-size: 16px; }
	.assets .leader a { text-decoration: none; }
	.attach .input { flex: 1; min-width: 160px; }
	@media (max-width: 640px) { .attach .input[type='file'] { flex-basis: 100%; } }
</style>
