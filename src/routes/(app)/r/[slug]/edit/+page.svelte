<script lang="ts">
	import RecipeEditor from '$lib/components/RecipeEditor.svelte';
	import { t } from '$lib/i18n';
	let { data, form } = $props();
</script>

<svelte:head><title>{t('Edit {name}', { name: data.recipe.name })} · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:20px">
	<h1>{t('Edit recipe')}</h1>
	<RecipeEditor recipe={data.recipe} image={data.recipe.image} cancelHref="/r/{data.recipe.slug}" error={form?.error} updatedAt={data.recipe.updatedAt} conflict={form && 'conflict' in form ? String(form.conflict) : null} />
</div>
