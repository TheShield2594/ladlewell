/**
 * Things browsers only offer on HTTPS and localhost, done another way when Ladlewell is opened at a plain
 * http:// address on the home network.
 */

/** A random UUID (version 4). `crypto.randomUUID` is missing over plain HTTP; `crypto.getRandomValues` isn't. */
export function randomId(source: Pick<Crypto, 'getRandomValues'> & { randomUUID?: () => string } = crypto): string {
	if (source.randomUUID) return source.randomUUID();
	const b = source.getRandomValues(new Uint8Array(16));
	b[6] = (b[6] & 0x0f) | 0x40;
	b[8] = (b[8] & 0x3f) | 0x80;
	const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
	return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/** Copy text, and say whether it was copied. Over plain HTTP there's no clipboard, so it's copied out of a text box. */
export async function copyText(text: string): Promise<boolean> {
	try {
		if (navigator.clipboard) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		/* not allowed: the text box may still be */
	}
	const focused = document.activeElement as HTMLElement | null;
	const box = document.createElement('textarea');
	box.value = text;
	box.readOnly = true;
	box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
	// Inside the open dialog, if there is one: it keeps focus to itself.
	(focused?.closest('[role="dialog"]') ?? document.body).append(box);
	box.select();
	try {
		return document.execCommand('copy');
	} catch {
		return false;
	} finally {
		box.remove();
		focused?.focus({ preventScroll: true });
	}
}
