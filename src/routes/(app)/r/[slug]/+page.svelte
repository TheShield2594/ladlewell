<script lang="ts">
	import RecipeView from './RecipeView.svelte';
	let { data, form } = $props();
</script>

<!-- Another recipe is a fresh page: ticks, an open form or a half-written note belong to the one they were made on. -->
{#key data.recipe.id}<RecipeView {data} {form} />{/key}
