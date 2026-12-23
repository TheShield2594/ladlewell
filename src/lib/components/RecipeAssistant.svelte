<script lang="ts">
	import { tick } from 'svelte';
	import { t } from '$lib/i18n';
	import { overlay } from '$lib/overlay';
	import Icon from './Icon.svelte';

	let { slug, name, scale, step, onclose }: { slug: string; name: string; scale: number; /** The step being cooked, counted from 1 */ step?: number; onclose: () => void } = $props();
	type Turn = { role: 'user' | 'assistant'; content: string };
	let turns = $state<Turn[]>([]);
	let question = $state('');
	let busy = $state(false);
	let error = $state('');
	let log: HTMLElement;
	const ideas = $derived([t('What can I use instead of an ingredient I’m missing?'), t('Can I make this ahead?'), t('How do I store the leftovers?')]);

	async function ask(q: string) {
		q = q.trim();
		if (!q || busy) return;
		busy = true;
		error = '';
		const history = $state.snapshot(turns);
		turns.push({ role: 'user', content: q });
		question = '';
		try {
			const res = await fetch(`/api/recipes/${encodeURIComponent(slug)}/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, history, scale, step }) });
			const body = await res.json().catch(() => null);
			if (!res.ok || !body?.answer) throw new Error(body?.message ?? '');
			turns.push({ role: 'assistant', content: body.answer });
		} catch (e) {
			// The question goes back in the box to send again, unless the next one is being typed there.
			turns = history;
			question ||= q;
			error = e instanceof TypeError ? t('You’re offline.') : (e as Error).message || t('Something went wrong.');
		}
		busy = false;
		await tick();
		log?.scrollTo({ top: log.scrollHeight });
	}
</script>

<div class="sheet-veil dim" onclick={onclose} role="presentation"></div>
<div class="phone-sheet dialog card ask" role="dialog" aria-modal="true" aria-label={t('Ask about this')} use:overlay={{ onclose, swipe: true }}>
	<div class="spread"><h2>{t('Ask about this')}</h2><button class="icon-btn" onclick={onclose} aria-label={t('Close')}><Icon name="x" /></button></div>
	<div class="log" bind:this={log} role="log" aria-label={name}>
		{#each turns as turn}<p class={turn.role}>{turn.content}</p>
		{:else}
			<div class="stack" style="gap:8px;justify-items:start">
				{#each ideas as idea (idea)}<button class="idea" onclick={() => ask(idea)}>{idea}</button>{/each}
			</div>
		{/each}
		{#if busy}<p class="muted small" role="status">{t('Thinking…')}</p>{/if}
	</div>
	{#if error}<p class="small err" role="alert">{error}</p>{/if}
	<form class="row nowrap" onsubmit={(e) => { e.preventDefault(); void ask(question); }}>
		<input class="input" bind:value={question} aria-label={t('Your question')} placeholder={t('Your question')} enterkeyhint="send" autocomplete="off" />
		<button class="btn solid" disabled={busy || !question.trim()}>{t('Ask')}</button>
	</form>
	<p class="small muted">{t('AI can be wrong. Check anything about allergies or food safety.')}</p>
</div>

<style>
	.ask { display: grid; gap: 14px; }
	.log { display: grid; gap: 10px; align-content: start; max-height: min(50dvh, 420px); overflow: auto; overscroll-behavior: contain; }
	.log p { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
	.user { justify-self: end; max-width: 85%; padding: 8px 12px; border-radius: 12px; background: var(--blush); }
	.assistant { font-family: var(--serif); font-size: 17px; }
	.idea { border: 1px solid var(--line-strong); background: none; border-radius: 12px; padding: 10px 14px; text-align: left; cursor: pointer; min-height: 44px; }
	@media (hover: hover) { .idea:hover { background: var(--blush); } }
	.nowrap { flex-wrap: nowrap; }
	.err { color: var(--danger); }
</style>
