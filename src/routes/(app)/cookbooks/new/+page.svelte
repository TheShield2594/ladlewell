<script lang="ts">
	import CookbookForm from '$lib/components/CookbookForm.svelte';
	let { data } = $props();
</script>

<svelte:head><title>New cookbook · Ladlewell</title></svelte:head>
<div class="page stack" style="gap:20px;max-width:860px">
	<a class="small muted" href="/cookbooks">← Cookbooks</a>
	<h1>New cookbook</h1>
	<CookbookForm terms={data.terms} submit="Make cookbook" />
</div>
