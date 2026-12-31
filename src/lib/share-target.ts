/**
 * What the phone's Share menu sent (the web app manifest's share_target: title, text and url) as an import.
 * Apps disagree on where the link goes: some fill `url`, many put it inside `text` ("Look at this https://…"),
 * a few in `title`. The first web address found wins; with none, the words are a recipe to paste.
 */
export function sharedImport(p: { url?: string | null; text?: string | null; title?: string | null }): { url: string } | { text: string } | null {
	// A url field that is a whole address is taken as it is: punctuation at its end belongs to it.
	const whole = p.url?.trim();
	if (whole && /^https?:\/\/\S+$/i.test(whole) && URL.canParse(whole)) return { url: new URL(whole).href };
	for (const s of [p.url, p.text, p.title]) {
		const url = firstWebAddress(s);
		if (url) return { url };
	}
	const text = [p.title, p.text].map((s) => s?.trim()).filter(Boolean).join('\n\n');
	return text ? { text } : null;
}

function firstWebAddress(s: string | null | undefined): string | null {
	for (const m of (s ?? '').matchAll(/https?:\/\/[^\s<>"']+/gi)) {
		const candidate = trimLink(m[0]);
		try {
			const u = new URL(candidate);
			if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
		} catch {
			/* not an address after all */
		}
	}
	return null;
}

const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const OPENS: Record<string, true> = { '(': true, '[': true, '{': true };

/**
 * A link found in prose without the sentence's closing punctuation. A closing bracket stays when the link
 * opened it ("…/recipe_(vegan)"), and goes when the sentence did ("(see https://…/recipe)").
 */
export function trimLink(raw: string): string {
	const count: Record<string, number> = {};
	for (const c of raw) if (c in OPENS || c in PAIRS) count[c] = (count[c] ?? 0) + 1;
	let end = raw.length;
	for (; end; end--) {
		const last = raw[end - 1];
		if (last in PAIRS && (count[PAIRS[last]] ?? 0) < count[last]) count[last]--;
		else if (!/[.,;:!?'’”"]/.test(last)) break;
	}
	return raw.slice(0, end);
}
