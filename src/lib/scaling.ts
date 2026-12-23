/** Ways to work out how much bigger or smaller to make a recipe. */

/** Kept to something a kitchen can mean, and short enough to read in an address. */
export function cleanScale(v: unknown): number {
	const n = Number(String(v ?? '').trim().replace(',', '.'));
	return Number.isFinite(n) && n > 0 ? Math.min(100, Math.max(0.01, Math.round(n * 10000) / 10000)) : 1;
}

export type PanShape = 'round' | 'square' | 'rect';
export interface Pan {
	shape: PanShape;
	/** Diameter, side or length, in any unit as long as both pans use the same */
	a: number;
	/** Width, for a rectangle */
	b?: number;
}

export const panArea = (p: Pan) => (p.shape === 'round' ? Math.PI * (p.a / 2) ** 2 : p.shape === 'square' ? p.a ** 2 : p.a * (p.b ?? 0));

/** How much to scale a recipe written for one pan to fill another to the same depth, or null without both sizes. */
export function panScale(from: Pan, to: Pan): number | null {
	const x = panArea(from);
	const y = panArea(to);
	return x > 0 && y > 0 ? cleanScale(y / x) : null;
}

/**
 * A link into a recipe or its cook mode at a scale. It goes after the #, which never reaches the server, so
 * the copy of the page saved for offline serves every scale.
 */
export const withScale = (href: string, scale: number | null | undefined) =>
	!scale || cleanScale(scale) === 1 ? href : `${href}#scale=${cleanScale(scale)}`;
export const scaleFromHash = (hash: string) => cleanScale(new URLSearchParams(hash.replace(/^#/, '')).get('scale'));

/** The amounts − and + step through for a recipe that doesn't say how many it serves. */
const STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 100];
export const nextScale = (scale: number, up: boolean) =>
	(up ? STEPS.find((s) => s > scale + 1e-6) : STEPS.findLast((s) => s < scale - 1e-6)) ?? scale;
