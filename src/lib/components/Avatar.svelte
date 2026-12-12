<script lang="ts">
	/** A person's profile picture, or the first letter of their name when they have none. */
	let { name, image = null, size = 32 }: { name: string | null | undefined; image?: string | null; size?: number } = $props();
	const letter = $derived((name ?? '').trim().charAt(0).toUpperCase() || '?');
</script>

{#if image}
	<img class="avatar" src="/images/{image}" alt="" width={size} height={size} style:width="{size}px" style:height="{size}px" loading="lazy" />
{:else}
	<span class="avatar letter" style:width="{size}px" style:height="{size}px" style:font-size="{Math.round(size * 0.45)}px" aria-hidden="true">{letter}</span>
{/if}

<style>
	.avatar { border-radius: 50%; flex: none; display: inline-block; vertical-align: middle; }
	img.avatar { object-fit: cover; background: var(--line); }
	.letter { display: inline-grid; place-items: center; background: var(--text); color: var(--surface); font-family: var(--serif); line-height: 1; }
</style>
