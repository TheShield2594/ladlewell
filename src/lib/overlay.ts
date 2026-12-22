/**
 * The shared behaviour of everything that opens over a page: sheets, pickers, search and menus.
 *
 * - Escape, and Android's back gesture, close it instead of leaving the page (CloseWatcher where it exists).
 * - Focus moves in, stays in, and goes back to where it was.
 * - On phones the page behind holds still, and a sheet follows a downward swipe and closes.
 */
import type { Action } from 'svelte/action';
import { t } from '$lib/i18n';

/** The width where the tab bar takes over from the sidebar and menus become bottom sheets. Same as in the CSS. */
export const PHONE = '(max-width: 900px)';

interface Options {
	onclose: () => void;
	/** A menu or panel that is part of the page on wide screens: there, only Escape and focus return apply. */
	phoneOnly?: boolean;
	/** Closes on a downward swipe (bottom sheets). */
	swipe?: boolean;
}

interface CloseWatcherLike extends EventTarget { destroy(): void }

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';
/** Open overlays, newest last: Escape and Tab belong to the top one only. */
const stack: HTMLElement[] = [];
let locks = 0;

export const overlay: Action<HTMLElement, Options> = (node, options) => {
	let opts = options!;
	const phone = matchMedia(PHONE).matches;
	const modal = phone || !opts.phoneOnly;
	const before = document.activeElement as HTMLElement | null;
	stack.push(node);

	if (modal) {
		if (phone && ++locks === 1) document.documentElement.style.overflow = 'hidden';
		// Whatever already took focus (a search field) keeps it.
		if (!node.contains(document.activeElement)) {
			node.tabIndex = -1;
			node.focus({ preventScroll: true });
		}
	}

	// A sheet that closes with a swipe or a tap outside also needs a button: neither works with a screen reader on a phone.
	if (opts.swipe && modal) {
		const close = Object.assign(document.createElement('button'), { type: 'button', className: 'sheet-close', textContent: t('Close') });
		close.addEventListener('click', () => opts.onclose());
		node.append(close);
	}

	const Watcher = (window as unknown as { CloseWatcher?: new () => CloseWatcherLike }).CloseWatcher;
	const watcher = Watcher ? new Watcher() : null;
	watcher?.addEventListener('close', () => opts.onclose());

	const key = (e: KeyboardEvent) => {
		if (stack[stack.length - 1] !== node) return;
		if (e.key === 'Escape' && !watcher) {
			e.stopPropagation();
			opts.onclose();
		} else if (e.key === 'Tab' && modal) {
			const all = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
			if (!all.length) return e.preventDefault();
			const [first, last] = [all[0], all[all.length - 1]];
			const at = document.activeElement;
			if (e.shiftKey && (at === first || at === node)) { e.preventDefault(); last.focus(); }
			else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
		}
	};
	document.addEventListener('keydown', key, true);

	// Swipe down to close. Only from a part that isn't itself scrolled, so reading back up never closes it.
	let startX = 0, startY = 0, startAt = 0, dy = 0;
	let drag: 'no' | 'maybe' | 'yes' = 'no';
	const down = (e: TouchEvent) => {
		// A second finger mid-swipe drops the sheet back into place.
		if (drag === 'yes') node.style.transform = '';
		drag = 'no';
		const target = e.target as HTMLElement;
		if (!opts.swipe || !phone || e.touches.length > 1 || target.closest('input, textarea, select, [data-noswipe]')) return;
		for (let el: HTMLElement | null = target; el && node.contains(el); el = el.parentElement) if (el.scrollTop > 0) return;
		drag = 'maybe';
		startX = e.touches[0].clientX;
		startY = e.touches[0].clientY;
		startAt = e.timeStamp;
		dy = 0;
	};
	const moveTo = (e: TouchEvent) => {
		if (drag === 'no') return;
		dy = e.touches[0].clientY - startY;
		if (drag === 'maybe') {
			const dx = Math.abs(e.touches[0].clientX - startX);
			if (Math.abs(dy) < 6 && dx < 6) return;
			if (dy <= dx) { drag = 'no'; return; }
			drag = 'yes';
			node.style.transition = 'none';
			node.style.animation = 'none';
		}
		if (e.cancelable) e.preventDefault();
		node.style.transform = `translateY(${Math.max(0, dy)}px)`;
	};
	const up = (e: TouchEvent) => {
		if (drag !== 'yes') return;
		drag = 'no';
		const fast = dy / Math.max(1, e.timeStamp - startAt) > 0.5;
		node.style.transition = 'transform 0.22s cubic-bezier(0.2, 0.7, 0.2, 1)';
		if (e.type === 'touchend' && (dy > node.offsetHeight * 0.3 || (fast && dy > 30))) {
			node.style.transform = 'translateY(100%)';
			setTimeout(() => opts.onclose(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160);
		} else node.style.transform = '';
	};
	node.addEventListener('touchstart', down, { passive: true });
	node.addEventListener('touchmove', moveTo, { passive: false });
	node.addEventListener('touchend', up);
	node.addEventListener('touchcancel', up);

	return {
		update(next) { opts = next!; },
		destroy() {
			stack.splice(stack.indexOf(node), 1);
			document.removeEventListener('keydown', key, true);
			watcher?.destroy();
			if (modal && phone && --locks === 0) document.documentElement.style.overflow = '';
			// Not if something else was focused in the meantime, such as the next sheet.
			if (before?.isConnected && (!document.activeElement || document.activeElement === document.body || node.contains(document.activeElement))) before.focus({ preventScroll: true });
		}
	};
};
