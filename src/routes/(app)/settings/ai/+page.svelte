<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
	const presets = [
		{ label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
		{ label: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2-vision' },
		{ label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: '' }
	];
	let baseUrl = $state(data.ai.baseUrl);
	let model = $state(data.ai.model);
</script>

<svelte:head><title>AI · Settings · Ladlewell</title></svelte:head>

<section class="card pane stack">
	<h2>AI provider</h2>
	<p class="muted">Optional. With a provider, you can make recipes from photos of cookbook pages or handwritten cards, ask for a new recipe, and tidy up messy pasted text. Any OpenAI-compatible API works, including a local Ollama so nothing leaves your network.</p>
	{#if data.fromEnv}<p class="ok small">These are set by environment variables (AI_BASE_URL, AI_API_KEY, AI_MODEL, AI_VISION_MODEL), which win over this form.</p>{/if}
	<div class="row">
		{#each presets as p}<button type="button" class="chip soft" onclick={() => { baseUrl = p.baseUrl; if (p.model) model = p.model; }}>{p.label}</button>{/each}
	</div>
	<form method="POST" action="?/save" use:enhance={() => ({ update }) => update({ reset: false })} class="stack">
		<label class="field"><span>API address</span><input class="input" name="baseUrl" bind:value={baseUrl} placeholder="https://api.openai.com/v1" /></label>
		<div class="grid2">
			<label class="field"><span>Model</span><input class="input" name="model" bind:value={model} placeholder="gpt-4o-mini" /></label>
			<label class="field"><span>Model for photos (if different)</span><input class="input" name="visionModel" value={data.ai.visionModel} placeholder="Same as above" /></label>
		</div>
		<label class="field"><span>API key</span><input class="input" name="apiKey" type="password" autocomplete="off" value={data.ai.hasKey ? '••••••••' : ''} placeholder="Not needed for Ollama" /></label>
		{#if data.ai.hasKey}<label class="row small"><input type="checkbox" name="clearKey" /> Remove the saved key</label>{/if}
		<div class="row">
			<button class="btn sm solid">Save</button>
			<button class="btn sm" formaction="?/test">Test</button>
			{#if form?.saved}<span class="small muted">Saved.</span>{/if}
		</div>
	</form>
	{#if form?.tested}<p class="ok">{form.tested}</p>{/if}
	{#if form?.error}<p class="err">{form.error}</p>{/if}
</section>
