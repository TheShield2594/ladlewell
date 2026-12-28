<script lang="ts">
	import { enhance } from '$lib/enhance.svelte';
	import { t } from '$lib/i18n';
	let { data, form } = $props();

	const presets = $derived([
		{ label: 'OpenAI', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
		{ label: t('Ollama (local)'), name: 'Ollama', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2-vision' },
		{ label: 'OpenRouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: '' }
	]);
	const taskLabels = $derived({
		parse: t('Splitting ingredient lines'),
		import: t('Tidying pasted text and Create with AI'),
		image: t('Reading recipes from photos'),
		ask: t('Answering questions about a recipe')
	} as Record<string, string>);

	let adding = $state(false);
	let draft = $state({ name: '', baseUrl: '', model: '' });
	const headerText = (h: Record<string, string>) => Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\n');
	const paramText = (p: Record<string, unknown>) => (Object.keys(p).length ? JSON.stringify(p, null, 2) : '');
	const keep = () => ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const closeAdd = () => async ({ result, update }: { result: { type: string }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
		await update({ reset: false });
		if (result.type === 'success') {
			adding = false;
			draft = { name: '', baseUrl: '', model: '' };
		}
	};
</script>

<svelte:head><title>{t('AI')} · {t('Settings')} · Ladlewell</title></svelte:head>

{#snippet providerFields(p: { id?: string; name: string; baseUrl: string; model: string; hasKey?: boolean; headers?: Record<string, string>; params?: Record<string, unknown>; timeoutSeconds?: number }, bindDraft: boolean)}
	{#if bindDraft}
		<div class="grid2">
			<label class="field"><span>{t('Name')}</span><input class="input" name="name" bind:value={draft.name} placeholder={t('e.g. OpenAI')} /></label>
			<label class="field"><span>{t('Model')}</span><input class="input" name="model" bind:value={draft.model} placeholder="gpt-4o-mini" required /></label>
		</div>
		<label class="field"><span>{t('API address')}</span><input class="input" name="baseUrl" bind:value={draft.baseUrl} placeholder="https://api.openai.com/v1" required /></label>
	{:else}
		<div class="grid2">
			<label class="field"><span>{t('Name')}</span><input class="input" name="name" value={p.name} /></label>
			<label class="field"><span>{t('Model')}</span><input class="input" name="model" value={p.model} required /></label>
		</div>
		<label class="field"><span>{t('API address')}</span><input class="input" name="baseUrl" value={p.baseUrl} required /></label>
	{/if}
	<label class="field"><span>{t('API key')}</span><input class="input" name="apiKey" type="password" autocomplete="off" value={p.hasKey ? '••••••••' : ''} placeholder={t('Not needed for Ollama')} /></label>
	{#if p.hasKey}<label class="row small"><input type="checkbox" name="clearKey" /> {t('Remove the saved key')}</label>{/if}
	<details class="more">
		<summary class="small">{t('Headers, parameters and timeout')}</summary>
		<div class="stack" style="margin-top:10px">
			<label class="field"><span>{t('Extra headers')} <span class="muted small">{t('one per line, “Name: value”')}</span></span><textarea class="textarea mono" name="headers" rows="3" placeholder="HTTP-Referer: https://recipes.example.com">{headerText(p.headers ?? {})}</textarea></label>
			<label class="field"><span>{t('Extra parameters')} <span class="muted small">{t('a JSON object added to each request')}</span></span><textarea class="textarea mono" name="params" rows="3" placeholder={'{"temperature": 0.7, "max_tokens": 4000}'}>{paramText(p.params ?? {})}</textarea></label>
			<label class="field" style="max-width:220px"><span>{t('Timeout (seconds)')}</span><input class="input" name="timeout" type="number" min="5" max="600" value={p.timeoutSeconds ?? 120} /></label>
		</div>
	</details>
{/snippet}

<section class="card pane stack">
	<h2>{t('AI providers')}</h2>
	<p class="muted">{t('Optional. With a provider, you can make recipes from photos of cookbook pages or handwritten cards, ask for a new recipe, and tidy up messy pasted text. Any OpenAI-compatible API works, including a local Ollama so nothing leaves your network.')}</p>

	{#each data.providers as p (p.id)}
		<div class="provider stack">
			{#if p.fromEnv}
				<div class="row"><strong class="serif grow">{p.name}</strong><span class="chip soft tiny">{t('from environment variables')}</span></div>
				<p class="small muted">{p.baseUrl} · {p.model}</p>
				<form method="POST" action="?/test" use:enhance={keep} class="row"><input type="hidden" name="id" value={p.id} /><button class="btn sm">{t('Test')}</button></form>
			{:else}
				<details>
					<summary class="row"><strong class="serif grow">{p.name}</strong><span class="small muted">{p.model}</span></summary>
					<form method="POST" action="?/saveProvider" use:enhance={keep} class="stack" style="margin-top:12px">
						<input type="hidden" name="id" value={p.id} />
						{@render providerFields(p, false)}
						<div class="row">
							<button class="btn sm solid">{t('Save')}</button>
							<button class="btn sm" formaction="?/test">{t('Test')}</button>
							<button class="btn sm ghost danger" formaction="?/deleteProvider" formnovalidate onclick={(e) => { if (!confirm(t('Remove this provider?'))) e.preventDefault(); }}>{t('Remove')}</button>
							{#if form?.saved === p.id}<span class="small muted" role="status">{t('Saved.')}</span>{/if}
						</div>
					</form>
				</details>
			{/if}
			{#if form?.id === p.id && form?.tested}<p class="ok small" role="status">{form.tested}</p>{/if}
			{#if form?.id === p.id && form?.error}<p class="err small" role="alert">{form.error}</p>{/if}
		</div>
	{:else}
		<p class="small muted">{t('No provider yet.')}</p>
	{/each}

	{#if adding}
		<form method="POST" action="?/saveProvider" use:enhance={closeAdd} class="provider stack">
			<div class="row">
				{#each presets as pr}<button type="button" class="chip soft" onclick={() => { draft = { name: pr.name, baseUrl: pr.baseUrl, model: pr.model || draft.model }; }}>{pr.label}</button>{/each}
			</div>
			{@render providerFields({ name: '', baseUrl: '', model: '' }, true)}
			<div class="row">
				<button class="btn sm solid">{t('Add provider')}</button>
				<button type="button" class="btn sm ghost" onclick={() => (adding = false)}>{t('Cancel')}</button>
			</div>
			{#if !form?.id && form?.error}<p class="err small" role="alert">{form.error}</p>{/if}
		</form>
	{:else}
		<div><button class="btn sm" onclick={() => (adding = true)}>{t('+ Add a provider')}</button></div>
	{/if}
	<p class="small muted">{t('AI_BASE_URL, AI_API_KEY, AI_MODEL and AI_VISION_MODEL add a provider from environment variables.')}</p>
</section>

{#if data.providers.length}
	<section class="card pane stack">
		<h2>{t('Which provider for what')}</h2>
		<form method="POST" action="?/tasks" use:enhance={keep} class="stack">
			{#each Object.keys(taskLabels) as task}
				<label class="field"><span>{taskLabels[task]}</span>
					<select class="select" name={task}>
						<option value="" selected={!data.tasks[task as keyof typeof data.tasks]}>{t('Default ({name})', { name: (task === 'image' ? data.providers.find((p) => p.id === 'env-vision') : null)?.name ?? data.providers[0].name })}</option>
						{#each data.providers as p (p.id)}<option value={p.id} selected={data.tasks[task as keyof typeof data.tasks] === p.id}>{p.name}</option>{/each}
					</select>
				</label>
			{/each}
			<div class="row"><button class="btn sm solid">{t('Save')}</button>{#if form?.tasksSaved}<span class="small muted" role="status">{t('Saved.')}</span>{/if}</div>
		</form>
	</section>
{/if}

<section class="card pane stack">
	<h2>{t('Prompts')}</h2>
	<p class="muted">{t('What Ladlewell asks the AI. Change one to suit your model or your kitchen; reset brings back the original.')}</p>
	{#each data.prompts as p (p.name)}
		<details class="provider">
			<summary class="row"><span class="grow">{t(p.label)}</span>{#if p.overridden}<span class="chip soft tiny">{t('changed')}</span>{/if}</summary>
			<form method="POST" action="?/prompt" use:enhance={keep} class="stack" style="margin-top:12px">
				<input type="hidden" name="name" value={p.name} />
				<textarea class="textarea mono" name="text" rows="8" aria-label={t(p.label)}>{p.text}</textarea>
				{#if p.placeholders.length}<p class="small muted">{t('Placeholders: {list}', { list: p.placeholders.join(', ') })}</p>{/if}
				<div class="row">
					<button class="btn sm solid">{t('Save')}</button>
					{#if p.overridden}<button class="btn sm ghost" name="reset" value="1">{t('Reset to the original')}</button>{/if}
					{#if form?.promptSaved === p.name}<span class="small muted" role="status">{t('Saved.')}</span>{/if}
				</div>
			</form>
		</details>
	{/each}
</section>

<style>
	.provider { border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; }
	summary { cursor: pointer; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
	.more summary { color: var(--muted, inherit); }
</style>
