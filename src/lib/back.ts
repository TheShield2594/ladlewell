/**
 * Back buttons inside the app. An installed app has no browser back button, so every page below the four
 * tabs draws its own. It goes back to where you came from (keeping your scroll position and filters) when
 * that was a page worth returning to, and otherwise follows its link to the page above.
 */
const KEY = 'ladlewell:visited';
/** Forms and focused tasks: finishing one shouldn't make Back reopen it. */
const TASK = /\/(edit|ingredients|cook|new|debug)$/;

let visited: Record<number, string> | null = null;
const index = () => (history.state as Record<string, unknown> | null)?.['sveltekit:history'] as number | undefined;

function read() {
	if (visited) return visited;
	try { visited = JSON.parse(sessionStorage.getItem(KEY) ?? '{}'); } catch { /* starts empty */ }
	return (visited ??= {});
}

/** Called after every navigation, from the root layout. */
export function recordVisit(path: string) {
	const i = index();
	if (i == null) return;
	const v = read();
	v[i] = path;
	// Going somewhere new from the middle of the history drops what was ahead.
	for (const k of Object.keys(v)) if (Number(k) > i || Number(k) < i - 50) delete v[Number(k)];
	try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* back buttons then follow their links */ }
}

export function goBack(e: MouseEvent) {
	if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
	const i = index();
	const from = i == null ? undefined : read()[i - 1];
	if (!from || TASK.test(from) || from === location.pathname) return;
	e.preventDefault();
	history.back();
}
