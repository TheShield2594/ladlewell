/** Widths a stored photo is served at besides its own: cards and thumbnails, and a large plate or a banner. */
export const PHOTO_WIDTHS = [480, 1280] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

/** Where a recipe's or journal entry's photo is: a stored file by its name, anything else by its address. */
export const photoUrl = (src: string) => (/^(https?:|\/|blob:)/.test(src) ? src : `/images/${src}`);

/** `src` and `srcset` for an <img>, so the browser picks a size that fits. Photos kept elsewhere have only their own. */
export function photoSources(src: string): { src: string; srcset?: string } {
	const url = photoUrl(src);
	if (url === src) return { src: url };
	const at = (w: PhotoWidth) => `${url}?w=${w}`;
	return { src: at(1280), srcset: PHOTO_WIDTHS.map((w) => `${at(w)} ${w}w`).join(', ') };
}
