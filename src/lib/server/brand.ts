import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './db';
import { getSetting, setSetting } from './settings';

/** A custom logo and the home-screen icons made from it live in DATA_DIR/brand. */
export const BRAND_DIR = join(DATA_DIR, 'brand');

export interface Brand {
	/** Bumped on every change so browsers and iOS pick up the new files. */
	v: number;
	/** File name of the uploaded logo, or null for the built-in ladle. */
	logo: string | null;
	/** Whether PNG home-screen icons were made from the logo. */
	icons: boolean;
	/** Home-screen background colour. */
	background: string;
}

export const ICONS = ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'maskable-512.png'] as const;
const LOGO_TYPES: Record<string, string> = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export const brand = (): Brand => ({ v: 0, logo: null, icons: false, background: '#F5E2D4', ...getSetting<Partial<Brand>>('brand', {}) });

const isPng = (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const sniff = (b: Buffer, ext: string) =>
	ext === 'png' ? isPng(b)
	: ext === 'jpg' ? b[0] === 0xff && b[1] === 0xd8
	: ext === 'webp' ? b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP'
	: /<svg[\s>]/i.test(b.subarray(0, 4096).toString('utf8'));

/** Save a new logo and the icons the browser rendered from it. Throws a readable message on bad input. */
export async function saveBrand(logo: File, icons: Partial<Record<(typeof ICONS)[number], File>>, background: string) {
	const ext = LOGO_TYPES[logo.type];
	if (!ext) throw new Error('Use an SVG, PNG, JPEG or WebP image.');
	if (logo.size > 2_000_000) throw new Error('Keep the logo under 2 MB.');
	const bytes = Buffer.from(await logo.arrayBuffer());
	if (!sniff(bytes, ext)) throw new Error('That file doesn’t look like the image type it claims to be.');
	const pngs: [string, Buffer][] = [];
	for (const name of ICONS) {
		const f = icons[name];
		if (!f || !f.size) continue;
		const b = Buffer.from(await f.arrayBuffer());
		if (!isPng(b) || b.length > 1_500_000) throw new Error('The home-screen icons didn’t come through; try again.');
		pngs.push([name, b]);
	}
	rmSync(BRAND_DIR, { recursive: true, force: true });
	mkdirSync(BRAND_DIR, { recursive: true });
	writeFileSync(join(BRAND_DIR, `logo.${ext}`), bytes);
	for (const [name, b] of pngs) writeFileSync(join(BRAND_DIR, name), b);
	setSetting('brand', {
		v: Date.now(),
		logo: `logo.${ext}`,
		icons: pngs.length === ICONS.length,
		background: /^#[0-9a-f]{6}$/i.test(background) ? background : '#F5E2D4'
	} satisfies Brand);
}

export function clearBrand() {
	rmSync(BRAND_DIR, { recursive: true, force: true });
	setSetting('brand', { v: Date.now(), logo: null, icons: false, background: '#F5E2D4' } satisfies Brand);
}

/** The bytes for /brand/<file>, or null to fall back to the built-in icon. */
export function brandFile(file: string): { body: Buffer; type: string } | null {
	const b = brand();
	if (file === 'logo') {
		if (!b.logo) return null;
		const p = join(BRAND_DIR, b.logo);
		return existsSync(p) ? { body: readFileSync(p), type: MIME[b.logo.split('.').pop()!] } : null;
	}
	if (!b.icons || !(ICONS as readonly string[]).includes(file)) return null;
	const p = join(BRAND_DIR, file);
	return existsSync(p) ? { body: readFileSync(p), type: 'image/png' } : null;
}

/** Links for <head> and the manifest; built-in icons are under /icons. */
export function iconLinks() {
	const b = brand();
	const at = (f: string) => (b.icons ? `/brand/${f}?v=${b.v}` : `/icons/${f}`);
	return {
		v: b.v,
		logo: b.logo ? `/brand/logo?v=${b.v}` : null,
		favicon: b.logo ? `/brand/logo?v=${b.v}` : '/favicon.svg',
		faviconType: b.logo ? MIME[b.logo.split('.').pop()!] : 'image/svg+xml',
		apple: at('apple-touch-icon.png'),
		i192: at('icon-192.png'),
		i512: at('icon-512.png'),
		maskable: at('maskable-512.png'),
		background: b.background
	};
}
