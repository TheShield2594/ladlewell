<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { t } from '$lib/i18n';
	import Icon from './Icon.svelte';
	import Avatar from './Avatar.svelte';

	/** Upload, crop and remove a profile picture. `username` says whose: your own, or (for admins) someone else's. */
	let { name, image, username }: { name: string; image: string | null; username: string } = $props();

	const V = 240; // the crop square on screen
	const OUT = 256; // the stored picture
	let img = $state<HTMLImageElement | null>(null);
	let src = $state<string | null>(null);
	let zoom = $state(1);
	let x = $state(0);
	let y = $state(0);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let drag: { px: number; py: number; x: number; y: number } | null = null;

	const base = $derived(img ? V / Math.min(img.naturalWidth, img.naturalHeight) : 1);
	const w = $derived(img ? img.naturalWidth * base * zoom : V);
	const h = $derived(img ? img.naturalHeight * base * zoom : V);
	const clamp = (v: number, size: number) => Math.min(0, Math.max(V - size, v));

	function pick(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		(e.currentTarget as HTMLInputElement).value = '';
		if (!file) return;
		error = null;
		if (!file.type.startsWith('image/')) return void (error = t('That isn’t an image.'));
		const url = URL.createObjectURL(file);
		const el = new Image();
		el.onload = () => {
			if (src) URL.revokeObjectURL(src);
			src = url;
			img = el;
			zoom = 1;
			const b = V / Math.min(el.naturalWidth, el.naturalHeight);
			x = (V - el.naturalWidth * b) / 2;
			y = (V - el.naturalHeight * b) / 2;
		};
		el.onerror = () => {
			URL.revokeObjectURL(url);
			error = t('That image couldn’t be read.');
		};
		el.src = url;
	}

	function setZoom(z: number) {
		// Zoom around the middle of the square.
		const k = z / zoom;
		const nx = V / 2 - (V / 2 - x) * k;
		const ny = V / 2 - (V / 2 - y) * k;
		zoom = z;
		x = clamp(nx, w);
		y = clamp(ny, h);
	}

	function down(e: PointerEvent) {
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		drag = { px: e.clientX, py: e.clientY, x, y };
	}
	function move(e: PointerEvent) {
		if (!drag) return;
		x = clamp(drag.x + e.clientX - drag.px, w);
		y = clamp(drag.y + e.clientY - drag.py, h);
	}
	/** Moves the picture the way the button says, like dragging it, for anyone who can't. */
	const nudge = (dx: number, dy: number) => { x = clamp(x + dx * 16, w); y = clamp(y + dy * 16, h); };
	function key(e: KeyboardEvent) {
		const step = e.shiftKey ? 20 : 5;
		const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
		if (e.key in d) {
			e.preventDefault();
			x = clamp(x + d[e.key][0], w);
			y = clamp(y + d[e.key][1], h);
		} else if (e.key === '+' || e.key === '=') setZoom(Math.min(4, zoom + 0.1));
		else if (e.key === '-') setZoom(Math.max(1, zoom - 0.1));
	}

	function cancel() {
		if (src) URL.revokeObjectURL(src);
		src = null;
		img = null;
	}

	const endpoint = $derived(`/api/users/${encodeURIComponent(username)}/image`);

	async function save() {
		if (!img) return;
		busy = true;
		error = null;
		try {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = OUT;
			const ctx = canvas.getContext('2d')!;
			const r = OUT / V;
			ctx.imageSmoothingQuality = 'high';
			ctx.drawImage(img, x * r, y * r, w * r, h * r);
			const blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => (b && b.type === 'image/webp' ? res(b) : canvas.toBlob(res, 'image/jpeg', 0.9)), 'image/webp', 0.9));
			if (!blob) throw new Error(t('That image couldn’t be read.'));
			const body = new FormData();
			body.set('image', blob, 'avatar');
			const res = await fetch(endpoint, { method: 'POST', body });
			if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? t('Couldn’t save the picture.'));
			cancel();
			await invalidateAll();
		} catch (e) {
			error = (e as Error).message;
		} finally {
			busy = false;
		}
	}

	async function remove() {
		if (!confirm(t('Remove the profile picture?'))) return;
		busy = true;
		error = null;
		try {
			const res = await fetch(endpoint, { method: 'DELETE' });
			if (!res.ok) throw new Error();
			await invalidateAll();
		} catch {
			error = t('Couldn’t remove the picture.');
		} finally {
			busy = false;
		}
	}
</script>

<div class="avatar-editor row">
	{#if img && src}
		<div class="stack" style="gap:8px">
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
			<div class="crop" style:width="{V}px" style:height="{V}px" tabindex="0" role="application" aria-label={t('Crop: drag or use the arrow keys to move the picture, + and − to zoom')}
				onpointerdown={down} onpointermove={move} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)} onkeydown={key}
				onwheel={(e) => { e.preventDefault(); setZoom(Math.min(4, Math.max(1, zoom - e.deltaY * 0.002))); }}>
				<img {src} alt="" draggable="false" style:width="{w}px" style:height="{h}px" style:transform="translate({x}px, {y}px)" />
				<span class="ring" aria-hidden="true"></span>
			</div>
			<div class="nudge">
				<button type="button" class="icon-btn" onclick={() => nudge(-1, 0)} aria-label={t('Move left')}><Icon name="back" size={18} /></button>
				<button type="button" class="icon-btn turn" onclick={() => nudge(0, -1)} aria-label={t('Move up')}><Icon name="back" size={18} /></button>
				<button type="button" class="icon-btn turn" onclick={() => nudge(0, 1)} aria-label={t('Move down')}><Icon name="next" size={18} /></button>
				<button type="button" class="icon-btn" onclick={() => nudge(1, 0)} aria-label={t('Move right')}><Icon name="next" size={18} /></button>
			</div>
			<label class="row small">{t('Zoom')} <input type="range" min="1" max="4" step="0.01" value={zoom} oninput={(e) => setZoom(+e.currentTarget.value)} style="flex:1" /></label>
			<div class="row">
				<button type="button" class="btn sm solid" onclick={save} disabled={busy}>{t('Save picture')}</button>
				<button type="button" class="btn sm ghost" onclick={cancel} disabled={busy}>{t('Cancel')}</button>
			</div>
		</div>
	{:else}
		<Avatar {name} {image} size={64} />
		<div class="row">
			<label class="btn sm">{image ? t('Change picture') : t('Add a picture')}<input type="file" accept="image/*" onchange={pick} hidden /></label>
			{#if image}<button type="button" class="btn sm ghost danger" onclick={remove} disabled={busy}>{t('Remove')}</button>{/if}
		</div>
	{/if}
	{#if error}<span class="err small" role="alert">{error}</span>{/if}
</div>

<style>
	.avatar-editor { gap: 14px; align-items: center; }
	.crop { position: relative; overflow: hidden; border-radius: 12px; background: var(--line); cursor: grab; touch-action: none; user-select: none; }
	.nudge { display: flex; justify-content: center; gap: 4px; }
	.turn { transform: rotate(90deg); }
	.crop:active { cursor: grabbing; }
	.crop img { position: absolute; left: 0; top: 0; max-width: none; transform-origin: 0 0; pointer-events: none; }
	.ring { position: absolute; inset: 0; border-radius: 50%; box-shadow: 0 0 0 999px rgba(0, 0, 0, 0.45); pointer-events: none; }
</style>
