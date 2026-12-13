/**
 * The small helpers the server modules used to each write on their own: reading a JSON
 * array column, and reading environment settings. One definition of each, so a column
 * or a flag behaves the same wherever it's read.
 */

export interface ListOptions {
	/** Trim each entry and drop the ones left empty, for columns whose callers rely on that. */
	trim?: boolean;
}

function parseList(v: unknown, { trim = false }: ListOptions = {}): string[] {
	const a: unknown = JSON.parse(String(v));
	if (!Array.isArray(a)) throw new Error(`a JSON list holds ${a === null ? 'null' : typeof a}, not an array`);
	return trim ? a.map(String).map((s) => s.trim()).filter(Boolean) : a.map(String);
}

/** A JSON array column's value as a list. Anything that isn't a JSON array — a parse
 *  error, an object, a plain string, null — reads as an empty list. */
export function jsonList(v: unknown, opts: ListOptions = {}): string[] {
	try {
		return parseList(v, opts);
	} catch {
		return [];
	}
}

/** The same read for columns that must not fail quietly: bad JSON is a loud error, so
 *  corrupt data (recipe substitutes, webhook events) is noticed instead of silently skipped. */
export function jsonListStrict(v: unknown, opts: ListOptions = {}): string[] {
	return parseList(v, opts);
}

/** An environment variable's value, trimmed; unset or blank reads as undefined. */
export const env = (name: string) => process.env[name]?.trim() || undefined;

/** An environment flag: 1/true/yes/on in any case are on, anything else is off;
 *  unset or blank reads as the default. */
export function envFlag(name: string, dflt = false): boolean {
	const v = env(name);
	return v ? /^(1|true|yes|on)$/i.test(v) : dflt;
}
