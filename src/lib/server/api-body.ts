import { error } from '@sveltejs/kit';
import { isRealDay } from '$lib/format';

export type Body = Record<string, unknown>;

/** The JSON object an API request sent; anything else is a 400. */
export async function readBody(request: Request): Promise<Body> {
	const b = await request.json().catch(() => null);
	if (!b || typeof b !== 'object' || Array.isArray(b)) throw error(400, 'Send a JSON object');
	return b as Body;
}

/*
 * One field each: undefined when it wasn't sent, so a change can leave it as it is, and a 400 when it's of the wrong
 * kind rather than a guess at what was meant.
 */

export function textField(b: Body, k: string): string | undefined {
	if (b[k] === undefined) return undefined;
	if (b[k] !== null && typeof b[k] !== 'string') throw error(400, `${k} is text`);
	return ((b[k] as string | null) ?? '').trim();
}

/** Text that can't be empty. */
export function nameField(b: Body, k: string): string | undefined {
	const v = textField(b, k);
	if (v === '') throw error(400, `${k} can’t be empty`);
	return v;
}

export function numberField(b: Body, k: string, ok: (n: number) => boolean, says: string): number | null | undefined {
	const v = b[k];
	if (v === undefined || v === null) return v;
	if (typeof v !== 'number' || !Number.isFinite(v) || !ok(v)) throw error(400, `${k} is ${says}`);
	return v;
}

export function flagField(b: Body, k: string): boolean | undefined {
	const v = b[k];
	if (v !== undefined && typeof v !== 'boolean') throw error(400, `${k} is true or false`);
	return v;
}

export function dayField(b: Body, k: string): string | null | undefined {
	const v = b[k];
	if (v === undefined || v === null) return v;
	if (!isRealDay(v)) throw error(400, `${k} is YYYY-MM-DD`);
	return v;
}
