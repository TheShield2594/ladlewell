/** Scrolls a sideways row of tabs so the current one (`aria-current`) is in view, now and whenever `key` changes. */
export function centerCurrent(node: HTMLElement, _key: unknown) {
	const run = () => requestAnimationFrame(() => {
		const el = node.querySelector<HTMLElement>('[aria-current]');
		if (el) node.scrollLeft = el.offsetLeft - node.offsetLeft - (node.clientWidth - el.offsetWidth) / 2;
	});
	run();
	return { update: run };
}
