/**
 * Recipes as PDF: one recipe, or a whole cookbook (title page, contents, one recipe per page).
 *
 * Text is set in PDF's built-in Helvetica plus Playfair Display for headings. What those lack (ł, Cyrillic, Greek…)
 * is set in Inter, embedded only in the PDFs that need it. Symbols are spelled out (⅓ → 1/3); letters none of
 * the fonts have (Japanese, Chinese…) are left out, which the pages offering the PDF say (see pdfLeavesOut), and
 * labels in such a language are in English. Photos are
 * included as JPEGs of a size for print, or as they are when they can't be resized and are JPEG or PNG.
 */
import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { IMAGE_DIR } from './db';
import { sizedPhoto } from './photo-sizes';
import { formatMinutes, formatQuantity, ingredientColumns, substitutesOf } from '$lib/format';
import { translate, type Params } from '$lib/i18n/core';
import type { Recipe } from '$lib/types';

const A4: [number, number] = [595.28, 841.89];
const M = 56;
const INK = '#2B211C';
const MUTED = '#7A6B61';
const EMBER = '#B5562F';
const RULE = '#E4D9CF';

type Doc = InstanceType<typeof PDFDocument>;

/* ───────────── text the fonts can show ───────────── */

// Windows-1252 beyond Latin-1: what Helvetica's encoding has besides U+0020–U+007E and U+00A0–U+00FF.
const WIN_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const SPELL: Record<string, string> = { '⁄': '/', '−': '-', '‐': '-', '‑': '-', '′': "'", '″': '"', '→': '->', '←': '<-', '≈': '~', '≤': '<=', '≥': '>=', '\u2009': ' ', '\u202f': ' ', '\u200b': '' };
const ok = (c: string) => {
	const n = c.codePointAt(0)!;
	return (n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff) || n === 0x0a || WIN_EXTRA.has(c);
};
/** Letters, and marks on them, of the alphabets Inter covers. */
const WIDE = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\u02b9-\u02bc]$/u;
const wideHas = (c: string) => WIDE.test(c) && !!wide()?.has(c);

/** Text as the PDF's fonts can show it: fractions spelled out, letters kept where a font has them, the rest dropped. */
export function pdfText(s: string | null | undefined): string {
	let out = '';
	for (const c of String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ')) {
		if (ok(c) || wideHas(c)) out += c;
		else if (c in SPELL) out += SPELL[c];
		else {
			// ⅓ → 1⁄3 → 1/3, ﬁ → fi
			const folded = c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
			const spelled = [...folded].map((x) => (ok(x) || wideHas(x) ? x : (SPELL[x] ?? ''))).join('');
			// A fraction glued to a whole number reads "1 1/2", not "11/2".
			out += /^\d+\/\d+$/.test(spelled) && /\d$/.test(out) ? ` ${spelled}` : spelled;
		}
	}
	return out;
}

/** Whether a PDF of this text would miss letters or digits. Symbols such as emoji don't count. */
export const pdfLeavesOut = (...texts: (string | null | undefined)[]) =>
	texts.some((s) => [...new Set(s ?? '')].some((c) => /[\p{L}\p{N}]/u.test(c) && !pdfText(c)));

/** Whether a recipe's PDF would, wherever the letters are in it. */
export const recipePdfLeavesOut = (r: Recipe) =>
	pdfLeavesOut(
		r.name, r.description, r.yieldText, r.cookTemp, ...r.categories, ...r.tags, ...r.tools,
		...r.ingredients.flatMap((i) => [i.section, i.food, i.unit, i.note, i.food ? null : i.originalText, ...substitutesOf(i)]),
		...r.steps.flatMap((x) => [x.section, x.text]), ...r.notes.flatMap((n) => [n.title, n.text]), ...Object.entries(r.extras ?? {}).flat()
	);

/** The page's labels in the reader's language when the fonts can show it, in English otherwise. */
export function pdfTranslator(locale: string | null | undefined) {
	return (key: string, params?: Params) => translate(pdfLeavesOut(translate(locale, key)) ? 'en' : locale, key, params);
}

/* ───────────── fonts ───────────── */

const req = () => createRequire(join(process.cwd(), 'package.json'));

let wideFont: { regular: Buffer; bold: Buffer; has: (c: string) => boolean } | null | undefined;
/** Inter with all its alphabets, for text Helvetica can't show. Null when it isn't installed. */
function wide() {
	if (wideFont !== undefined) return wideFont;
	try {
		const dir = dirname(req().resolve('@expo-google-fonts/inter/package.json'));
		const regular = readFileSync(join(dir, '400Regular/Inter_400Regular.ttf'));
		const bold = readFileSync(join(dir, '700Bold/Inter_700Bold.ttf'));
		// pdfkit opens the font; what it can show is asked of that.
		const probe = new PDFDocument({ autoFirstPage: false }).registerFont('Wide', regular).font('Wide') as unknown as { _font: { font: { characterSet: number[] } } };
		const chars = new Set(probe._font.font.characterSet);
		wideFont = { regular, bold, has: (c) => chars.has(c.codePointAt(0)!) };
	} catch {
		wideFont = null;
	}
	return wideFont;
}

/** The font for a line of prepared text (see pdfText): one that has all of it, so its letters match. */
const sans = (text: string, bold = false) => ([...text].every(ok) ? (bold ? 'Helvetica-Bold' : 'Helvetica') : bold ? 'Wide-Bold' : 'Wide');

let serifFiles: { regular: Buffer; bold: Buffer } | null | undefined;
function serif() {
	if (serifFiles !== undefined) return serifFiles;
	try {
		const dir = join(dirname(req().resolve('@fontsource/playfair-display/LICENSE')), 'files');
		const file = (w: number) => join(dir, `playfair-display-latin-${w}-normal.woff`);
		serifFiles = existsSync(file(400)) && existsSync(file(700)) ? { regular: readFileSync(file(400)), bold: readFileSync(file(700)) } : null;
	} catch {
		serifFiles = null;
	}
	return serifFiles;
}

// Playfair's Latin subset lacks these; such headings fall back to Times.
const NOT_IN_SERIF = /[ŠšŽžŸƒ]/;

function setup(doc: Doc) {
	const s = serif();
	if (s) {
		doc.registerFont('Serif', s.regular);
		doc.registerFont('Serif-Bold', s.bold);
	}
	const w = wide();
	if (w) {
		doc.registerFont('Wide', w.regular);
		doc.registerFont('Wide-Bold', w.bold);
	}
	return (text: string, bold = true) => (![...text].every(ok) ? sans(text, bold) : s && !NOT_IN_SERIF.test(text) ? (bold ? 'Serif-Bold' : 'Serif') : bold ? 'Times-Bold' : 'Times-Roman');
}

/* ───────────── layout helpers ───────────── */

const width = (doc: Doc) => doc.page.width - M * 2;
const bottom = (doc: Doc) => doc.page.height - M;

/** Start a new page unless `need` points still fit on this one. */
function room(doc: Doc, need: number) {
	if (doc.y + need > bottom(doc)) doc.addPage();
}

function heading(doc: Doc, text: string) {
	room(doc, 60);
	doc.moveDown(0.9);
	const y = doc.y;
	const label = pdfText(text).toUpperCase();
	doc.font(sans(label, true)).fontSize(9).fillColor(EMBER).text(label, M, y, { characterSpacing: 1.4, width: width(doc) });
	doc.moveTo(M, doc.y + 3).lineTo(M + width(doc), doc.y + 3).lineWidth(0.6).strokeColor(RULE).stroke();
	doc.y += 9;
	doc.fillColor(INK);
}

async function imageFile(r: Recipe): Promise<Buffer | null> {
	if (!r.image || r.image.includes('/') || r.image.includes('..')) return null;
	// The originals would make a large cookbook hundreds of megabytes, all of it in memory.
	const sized = await sizedPhoto(r.image, 1280, 'jpg');
	if (sized) return sized;
	if (!/\.(jpe?g|png)$/i.test(r.image)) return null;
	const p = join(IMAGE_DIR, r.image);
	try {
		return existsSync(p) ? readFileSync(p) : null;
	} catch {
		return null;
	}
}

/* ───────────── one recipe ───────────── */

async function drawRecipe(doc: Doc, r: Recipe, t: (key: string, params?: Params) => string, serifFor: (s: string, bold?: boolean) => string, locale: string | null) {
	const W = width(doc);
	const photo = await imageFile(r);
	if (photo) {
		const h = 190;
		try {
			doc.save();
			doc.roundedRect(M, M, W, h, 10).clip();
			doc.image(photo, M, M, { cover: [W, h], align: 'center', valign: 'center' });
			doc.restore();
			doc.y = M + h + 18;
		} catch {
			doc.restore();
			doc.y = M;
		}
	}
	const name = pdfText(r.name);
	doc.font(serifFor(name)).fontSize(26).fillColor(INK).text(name, M, doc.y, { width: W, lineGap: 2 });

	const minutes = r.totalMinutes || (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) || null;
	const meta = [
		r.prepMinutes ? t('Prep {time}', { time: formatMinutes(r.prepMinutes, locale) }) : null,
		r.cookMinutes ? t('Cook {time}', { time: formatMinutes(r.cookMinutes, locale) }) : null,
		minutes && (r.prepMinutes || r.cookMinutes) ? t('Total {time}', { time: formatMinutes(minutes, locale) }) : minutes ? formatMinutes(minutes, locale) : null,
		r.yieldText || (r.servings ? t('Serves {n}', { n: formatQuantity(r.servings) }) : null),
		r.cookTemp
	].filter(Boolean);
	const facts = pdfText(meta.join('   ·   '));
	if (facts) doc.moveDown(0.3).font(sans(facts)).fontSize(9.5).fillColor(MUTED).text(facts, { width: W });
	const terms = pdfText([...r.categories, ...r.tags.map((x) => `#${x}`)].join(', '));
	if (terms) doc.moveDown(0.2).font(sans(terms)).fontSize(9).fillColor(MUTED).text(terms, { width: W });
	const about = pdfText(r.description);
	if (about) doc.moveDown(0.6).font(serifFor(about, false)).fontSize(11.5).fillColor(INK).text(about, { width: W, lineGap: 2 });

	if (r.ingredients.length) {
		heading(doc, t('Ingredients'));
		let section: string | null = null;
		for (const i of r.ingredients) {
			if (!i.food && !i.note && !i.originalText) continue;
			if ((i.section ?? null) !== section) {
				section = i.section ?? null;
				if (section) {
					room(doc, 36);
					doc.moveDown(0.3).font(sans(pdfText(section), true)).fontSize(9.5).fillColor(MUTED).text(pdfText(section), M, doc.y, { width: W });
					doc.moveDown(0.2);
				}
			}
			const c = ingredientColumns(i, 1, 'original');
			const amount = pdfText(c.amount);
			const what = pdfText(c.what);
			const list = substitutesOf(i);
			const subs = list.length ? pdfText('   ' + t('or {list}', { list: list.join(', ') })) : '';
			// One font for the whole line, or its parts would sit at different heights.
			const line = amount + what + subs;
			room(doc, 16);
			doc.fontSize(10.5).fillColor(INK);
			if (amount) doc.font(sans(line, true)).text(amount + '  ', M + 10, doc.y, { continued: true, width: W - 10 });
			doc.font(sans(line)).text(what, amount ? undefined : M + 10, amount ? undefined : doc.y, { width: W - 10, lineGap: 1.5, continued: !!subs });
			if (subs) doc.fillColor(MUTED).text(subs);
			doc.fillColor(INK).moveDown(0.15);
		}
	}

	if (r.steps.length) {
		heading(doc, t('Method'));
		let section: string | null = null;
		r.steps.forEach((s, n) => {
			if (s.section && s.section !== section) {
				room(doc, 40);
				doc.moveDown(0.2).font(sans(pdfText(s.section), true)).fontSize(9.5).fillColor(MUTED).text(pdfText(s.section), M, doc.y, { width: W });
				doc.moveDown(0.3);
			}
			section = s.section ?? null;
			const text = pdfText(s.text);
			doc.font(sans(text)).fontSize(10.5);
			const h = doc.heightOfString(text, { width: W - 30, lineGap: 2 });
			room(doc, Math.min(h, 80) + 6);
			const y = doc.y;
			doc.font(serifFor(String(n + 1))).fontSize(13).fillColor(MUTED).text(String(n + 1), M, y - 3, { width: 24, lineBreak: false });
			doc.font(sans(text)).fontSize(10.5).fillColor(INK).text(text, M + 30, y, { width: W - 30, lineGap: 2 });
			doc.moveDown(0.6);
		});
	}

	if (r.notes.length) {
		heading(doc, t('Notes'));
		for (const note of r.notes) {
			room(doc, 30);
			const title = pdfText(note.title);
			const text = pdfText(note.text);
			if (title) doc.font(sans(title, true)).fontSize(10.5).fillColor(INK).text(title, M, doc.y, { width: W });
			doc.font(sans(text)).fontSize(10.5).fillColor(INK).text(text, M, doc.y, { width: W, lineGap: 1.5 });
			doc.moveDown(0.5);
		}
	}

	const nutrition = r.nutrition && !r.settings.hideNutrition ? Object.entries(r.nutrition).filter(([, v]) => v) : [];
	if (nutrition.length) {
		heading(doc, `${t('Nutrition')} (${t('per serving')})`);
		const label = (k: string) =>
			({ calories: t('Calories'), protein: t('Protein'), fat: t('Fat'), saturatedFat: t('Saturated fat'), carbohydrate: t('Carbs'), sugar: t('Sugar'), fiber: t('Fibre'), sodium: t('Sodium'), cholesterol: t('Cholesterol') })[k] ?? k;
		const text = pdfText(nutrition.map(([k, v]) => `${label(k)} ${v}`).join('   ·   '));
		doc.font(sans(text)).fontSize(10).fillColor(INK).text(text, M, doc.y, { width: W });
	}

	const extras = Object.entries(r.extras ?? {});
	if (extras.length) {
		heading(doc, t('Extras'));
		for (const [k, v] of extras) {
			room(doc, 16);
			const [key, value] = [pdfText(k), pdfText(v)];
			doc.font(sans(key + value, true)).fontSize(10).fillColor(INK).text(key + ':  ', M, doc.y, { continued: true, width: W });
			doc.font(sans(key + value)).text(value);
			doc.moveDown(0.15);
		}
	}

	if (r.tools.length) {
		heading(doc, t('Tools'));
		const tools = pdfText(r.tools.join(', '));
		doc.font(sans(tools)).fontSize(10).fillColor(INK).text(tools, M, doc.y, { width: W });
	}

	if (r.sourceUrl && /^https?:\/\//i.test(r.sourceUrl)) {
		room(doc, 30);
		const source = pdfText(`${t('Source:')} ${r.sourceUrl}`);
		doc.moveDown(1.2).font(sans(source)).fontSize(8.5).fillColor(MUTED).text(source, M, doc.y, { width: W, link: r.sourceUrl });
	}
}

/* ───────────── documents ───────────── */

function finish(doc: Doc): Promise<Uint8Array> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		doc.on('data', (c: Buffer) => chunks.push(c));
		doc.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
		doc.on('error', reject);
		doc.end();
	});
}

/** Page numbers and the site's name at the foot of every page from `first` on. */
function footers(doc: Doc, label: string, first: number, t: (key: string, params?: Params) => string) {
	const range = doc.bufferedPageRange();
	for (let i = Math.max(first, range.start); i < range.start + range.count; i++) {
		doc.switchToPage(i);
		const keep = doc.page.margins.bottom;
		doc.page.margins.bottom = 0; // writing in the margin would otherwise start a new page
		const [left, right] = [pdfText(label), pdfText(t('Page {n}', { n: i + 1 }))];
		doc.font(sans(left + right)).fontSize(8).fillColor(MUTED);
		// A one-line height, so a long label is cut short instead of running onto a new page.
		doc.text(left, M, doc.page.height - 34, { width: width(doc) / 2 - 10, height: 12, lineBreak: false, ellipsis: true });
		doc.text(right, M + width(doc) / 2, doc.page.height - 34, { width: width(doc) / 2, align: 'right', lineBreak: false });
		doc.page.margins.bottom = keep;
	}
}

const newDoc = (title: string, site: string) =>
	new PDFDocument({ size: A4, margin: M, bufferPages: true, autoFirstPage: true, info: { Title: pdfText(title), Creator: pdfText(site), Producer: 'Ladlewell' } });

export async function recipePdf(r: Recipe, opts: { site: string; locale?: string | null }): Promise<Uint8Array> {
	const t = pdfTranslator(opts.locale);
	const doc = newDoc(r.name, opts.site);
	const serifFor = setup(doc);
	await drawRecipe(doc, r, t, serifFor, opts.locale ?? null);
	footers(doc, `${r.name} · ${opts.site}`, 0, t);
	return finish(doc);
}

export const MAX_COOKBOOK_RECIPES = 500;

export async function cookbookPdf(
	book: { name: string; description: string },
	recipes: Recipe[],
	opts: { site: string; locale?: string | null; total?: number }
): Promise<Uint8Array> {
	const t = pdfTranslator(opts.locale);
	const doc = newDoc(book.name, opts.site);
	const serifFor = setup(doc);
	const W = width(doc);

	// Title page
	const title = pdfText(book.name);
	doc.y = doc.page.height * 0.34;
	doc.font(serifFor(title)).fontSize(38).fillColor(INK).text(title, M, doc.y, { width: W, align: 'center' });
	doc.moveTo(doc.page.width / 2 - 30, doc.y + 14).lineTo(doc.page.width / 2 + 30, doc.y + 14).lineWidth(1).strokeColor(EMBER).stroke();
	doc.y += 32;
	const about = pdfText(book.description);
	if (about) doc.font(serifFor(about, false)).fontSize(13).fillColor(INK).text(about, M + 30, doc.y, { width: W - 60, align: 'center', lineGap: 3 });
	const when = pdfText(`${(opts.total ?? 0) > recipes.length ? t('The first {n} of {total} recipes, A–Z', { n: recipes.length, total: opts.total! }) : recipes.length === 1 ? t('{n} recipe', { n: 1 }) : t('{n} recipes', { n: recipes.length })}   ·   ${new Date().toLocaleDateString(pdfLeavesOut(translate(opts.locale, 'Contents')) ? 'en' : (opts.locale ?? 'en'), { year: 'numeric', month: 'long', day: 'numeric' })}`);
	doc.moveDown(2).font(sans(when)).fontSize(10).fillColor(MUTED).text(when, M, doc.y, { width: W, align: 'center' });
	const site = pdfText(opts.site);
	doc.font(sans(site)).fontSize(9).fillColor(MUTED).text(site, M, doc.page.height - M - 20, { width: W, align: 'center', lineBreak: false });

	// Contents: leave room now, fill in once the page numbers are known.
	const LINE = 19;
	const firstFits = Math.floor((bottom(doc) - M - 60) / LINE);
	const laterFits = Math.floor((bottom(doc) - M) / LINE);
	const contentsPages = recipes.length ? 1 + Math.max(0, Math.ceil((recipes.length - firstFits) / laterFits)) : 0;
	// A long description can run the title section onto more pages; the contents start after it.
	const contentsStart = doc.bufferedPageRange().start + doc.bufferedPageRange().count;
	for (let i = 0; i < contentsPages; i++) doc.addPage();

	// One recipe per page (long ones run on)
	const starts: number[] = [];
	for (const [n, r] of recipes.entries()) {
		doc.addPage();
		starts.push(doc.bufferedPageRange().start + doc.bufferedPageRange().count - 1);
		doc.addNamedDestination(`recipe-${n}`);
		doc.outline.addItem(pdfText(r.name));
		await drawRecipe(doc, r, t, serifFor, opts.locale ?? null);
	}

	// Fill in the contents
	recipes.forEach((r, n) => {
		const onFirst = n < firstFits;
		const page = contentsStart + (onFirst ? 0 : 1 + Math.floor((n - firstFits) / laterFits));
		doc.switchToPage(page);
		const row = onFirst ? n : (n - firstFits) % laterFits;
		if (n === 0) doc.font(serifFor(pdfText(t('Contents')))).fontSize(24).fillColor(INK).text(pdfText(t('Contents')), M, M, { width: W });
		const y = (onFirst ? M + 60 : M) + row * LINE;
		const pageNo = String(starts[n] + 1);
		const name = pdfText(r.name);
		doc.font(sans(name)).fontSize(10.5).fillColor(INK);
		doc.text(name, M, y, { width: W - 50, height: LINE - 4, lineBreak: false, ellipsis: true, goTo: `recipe-${n}` });
		const nameEnd = M + Math.min(doc.widthOfString(name), W - 50);
		doc.moveTo(nameEnd + 6, y + 9).lineTo(M + W - 32, y + 9).dash(1, { space: 2.5 }).lineWidth(0.6).strokeColor(RULE).stroke().undash();
		doc.fillColor(MUTED).text(pageNo, M + W - 30, y, { width: 30, align: 'right', lineBreak: false, goTo: `recipe-${n}` });
	});

	footers(doc, `${book.name} · ${opts.site}`, 1, t);
	return finish(doc);
}
