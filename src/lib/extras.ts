/** Recipe extras: free-form key/value fields (Mealie's "extras"). */

export const MAX_EXTRAS = 50;
/** Extras as a plain string → string map: keys trimmed and unique, empty keys dropped, values as text. */
export function cleanExtras(v: unknown): Record<string, string> {
	// A Map, so keys like "__proto__" stay ordinary keys.
	const out = new Map<string, string>();
	const entries: [unknown, unknown][] = Array.isArray(v)
		? v.map((e: any) => (Array.isArray(e) ? [e[0], e[1]] : [e?.key ?? e?.name ?? e?.keyName ?? e?.key_name, e?.value]))
		: v && typeof v === 'object' ? Object.entries(v) : [];
	for (const [k, val] of entries) {
		const key = String(k ?? '').trim().replace(/\s+/g, ' ').slice(0, 100);
		if (!key || out.has(key)) continue;
		out.set(key, val == null ? '' : (typeof val === 'object' ? JSON.stringify(val) : String(val)).slice(0, 5000));
		if (out.size >= MAX_EXTRAS) break;
	}
	return Object.fromEntries(out);
}
