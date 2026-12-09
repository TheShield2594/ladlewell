<script lang="ts">
	import RecipeEditor from '$lib/components/RecipeEditor.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>Edit {data.recipe.name} · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:20px">
	<h1>Edit recipe</h1>
	<RecipeEditor recipe={data.recipe} image={data.recipe.image} cancelHref="/r/{data.recipe.slug}" error={form?.error} />
</div>
