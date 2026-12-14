/**
 * What the phone's Share menu sent (the web app manifest's share_target: title, text and url) as an import.
 * Apps disagree on where the link goes: some fill `url`, many put it inside `text` ("Look at this https://…"),
 * a few in `title`. The first web address found wins; with none, the words are a recipe to paste.
 */
export function sharedImport(p: { url?: string | null; text?: string | null; title?: string | null }): { url: string } | { text: string } | null {
	for (const s of [p.url, p.text, p.title]) {
		const url = firstWebAddress(s);
		if (url) return { url };
	}
	const text = [p.title, p.text].map((s) => s?.trim()).filter(Boolean).join('\n\n');
	return text ? { text } : null;
}

function firstWebAddress(s: string | null | undefined): string | null {
	for (const m of (s ?? '').matchAll(/https?:\/\/[^\s<>"']+/gi)) {
		// A sentence's closing punctuation isn't part of the link.
		const candidate = m[0].replace(/[.,;:!?)\]}]+$/, '');
		try {
			const u = new URL(candidate);
			if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
		} catch {
			/* not an address after all */
		}
	}
	return null;
}
