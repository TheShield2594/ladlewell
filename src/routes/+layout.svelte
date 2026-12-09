<script lang="ts">
	import '../app.css';
	let { children } = $props();
</script>

<svelte:head><title>Ladlewell</title></svelte:head>
<svelte:body />
{@render children()}
