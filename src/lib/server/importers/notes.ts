/** Mela, Cookmate, Cooklang and MealMaster. */
import { createHash } from 'node:crypto';
import { parse as parseHtml, type HTMLElement } from 'node-html-parser';
import { cleanText, findTimer, parseDuration, parseIngredient, parseServings } from '$lib/parse';
import type { Ingredient, Note, RecipeDraft, Step } from '$lib/types';
import { parseFrontMatter } from './more';
import { firstBy, lines, outermost, toStep, trimEndOf, uniq } from './shared';
import type { ImportBundle, ImportedRecipe, ImportItem } from './types';
import { basename, json, text, type Files } from './zip';

type O = Record<string, any>;
const isUrl = (s: unknown): s is string => typeof s === 'string' && /^https?:\/\//i.test(s.trim());
const yieldOf = (v: unknown) => ({ servings: parseServings(v || null), yieldText: v && /\D/.test(String(v).trim()) ? String(v).trim() : null });
const markdown = (s: string) => s.replace(/\[([^[\]]+)\]\([^[)\n]*\)/g, '$1').replace(/(\*\*|\*|__)(?=\S)(.{1,300}?)(?<=\S)\1/g, '$2').trim();
const byExt = (files: Files, re: RegExp) => Object.keys(files).filter((k) => re.test(k));
/** Two recipes in one file that would share an id: the later ones are numbered, so neither replaces the other. */
function distinctly() {
	const seen = new Map<string, number>();
	return (id: string) => {
		const n = (seen.get(id) ?? 0) + 1;
		seen.set(id, n);
		return n === 1 ? id : `${id} #${n}`;
	};
}
/** Replace everything from `open` to the next `close`; an `open` that is never closed is left as it is. */
function between(src: string, open: string, close: string, put: (inner: string) => string): string {
	let out = '';
	let at = 0;
	for (;;) {
		const from = src.indexOf(open, at);
		const to = from < 0 ? -1 : src.indexOf(close, from + open.length);
		if (to < 0) return out + src.slice(at);
		out += src.slice(at, from) + put(src.slice(from + open.length, to));
		at = to + close.length;
	}
}
/** One bad file is reported and the rest still come over. */
function* each(names: string[], read: (name: string) => Iterable<ImportItem>): Generator<ImportItem> {
	for (const n of names) {
		try {
			yield* read(n);
		} catch (e) {
			yield { failed: `${basename(n)}: ${(e as Error).message}` };
		}
	}
}

/* ─────────────── Mela: .melarecipe is JSON, .melarecipes a zip of them ─────────────── */

/** Lines under "# Heading" lines, each with the heading it's under. */
function headed(src: unknown) {
	let section: string | null = null;
	return lines(src).flatMap((l) => {
		const h = l.match(/^#+\s*(\S[\s\S]*)$/);
		if (h) section = markdown(h[1]).replace(/:$/, '');
		return h ? [] : [{ text: markdown(l), section }];
	});
}

export function melaRecipe(r: O): RecipeDraft {
	const notes: Note[] = [];
	if (r.notes?.trim()) notes.push({ title: '', text: markdown(String(r.notes)) });
	if (r.nutrition?.trim()) notes.push({ title: 'Nutrition', text: markdown(String(r.nutrition)) });
	return {
		name: cleanText(r.title) || 'Untitled recipe',
		description: markdown(String(r.text ?? '')),
		sourceUrl: isUrl(r.link) ? r.link.trim() : null,
		prepMinutes: parseDuration(r.prepTime), cookMinutes: parseDuration(r.cookTime), totalMinutes: parseDuration(r.totalTime),
		...yieldOf(r.yield),
		ingredients: headed(r.ingredients).map((l) => ({ ...parseIngredient(l.text), section: l.section })),
		steps: headed(r.instructions).map((l) => toStep(l.text.replace(/^\d+[.)]\s+/, ''), l.section)),
		notes,
		categories: uniq((Array.isArray(r.categories) ? r.categories : []).map(String))
	};
}

const MELA = /\.melarecipe$/i;
export const isMela = (files: Files) => byExt(files, MELA).length > 0;
export function mela(files: Files): ImportBundle {
	return {
		source: 'mela',
		recipes: each(byExt(files, MELA), function* (k): Generator<ImportedRecipe> {
			const r: O = json(files[k]);
			const photo = Array.isArray(r.images) ? r.images.find((i: unknown) => typeof i === 'string' && i) : null;
			yield { externalId: String(r.id || r.title || k), draft: melaRecipe(r), image: photo ? Uint8Array.from(Buffer.from(photo, 'base64')) : null, favorite: !!r.favorite };
		})
	};
}

/* ─────────────── Cookmate (My CookBook): an XML <cookbook> of <recipe>s, usually zipped with its photos ─────────────── */

export const looksLikeCookmate = (src: string) => {
	const at = src.search(/<cookbook[\s>]/i);
	return at >= 0 && /<recipe[\s>]/i.test(src.slice(at));
};
const cookmateXml = (files: Files) => byExt(files, /\.xml$/i).find((k) => looksLikeCookmate(text(files[k])));
export const isCookmate = (files: Files) => !!cookmateXml(files);

export function cookmateRecipe(el: HTMLElement): RecipeDraft {
	const child = (tag: string) => el.childNodes.find((c): c is HTMLElement => (c as HTMLElement).rawTagName?.toLowerCase() === tag);
	const plain = (tag: string) => cleanText(child(tag)?.innerHTML ?? '');
	/** A list is <li> children in newer exports, lines of text in older ones. */
	const list = (tag: string) => {
		const c = child(tag);
		const li = outermost(c?.querySelectorAll('li') ?? []);
		return li.length ? li.map((x) => cleanText(x.innerHTML)).filter(Boolean) : lines(cleanText(c?.innerHTML ?? ''));
	};
	let section: string | null = null;
	const ingredients = list('ingredient').flatMap((l): Ingredient[] => {
		if (/^[^\d]{2,40}:$/.test(l)) { section = l.slice(0, -1); return []; }
		return [{ ...parseIngredient(l), section }];
	});
	const comments = list('comments').join('\n');
	const nutrition = list('nutrition').join('\n');
	return {
		name: plain('title') || 'Untitled recipe',
		description: list('description').join('\n'),
		sourceUrl: isUrl(plain('url')) ? plain('url') : null,
		prepMinutes: parseDuration(plain('preptime')), cookMinutes: parseDuration(plain('cooktime')), totalMinutes: parseDuration(plain('totaltime')),
		...yieldOf(plain('quantity')),
		ingredients,
		steps: list('recipetext').map((s) => toStep(s.replace(/^\d+[.)]\s+/, ''))),
		notes: [...(comments ? [{ title: '', text: comments }] : []), ...(nutrition ? [{ title: 'Nutrition', text: nutrition }] : [])],
		categories: uniq(outermost(el.querySelectorAll('category')).map((c) => cleanText(c.innerHTML))),
		tags: uniq(outermost(el.querySelectorAll('tag')).map((c) => cleanText(c.innerHTML)))
	};
}

export function cookmate(files: Files): ImportBundle {
	// The HTML reader takes any tag; self-closing ones have to be closed for it.
	const src = between(text(files[cookmateXml(files)!]).replace(/<([a-z]+)\s*\/>/gi, '<$1></$1>'), '<![CDATA[', ']]>', (inner) => inner);
	const found = outermost(parseHtml(src, { lowerCaseTagName: true }).querySelectorAll('recipe'));
	const byName = firstBy(Object.keys(files), basename);
	const id = distinctly();
	return {
		source: 'cookmate',
		recipes: found.map((el): ImportedRecipe => {
			const draft = cookmateRecipe(el);
			const path = cleanText(el.querySelector('imagepath')?.innerHTML ?? '');
			const url = cleanText(el.querySelector('imageurl')?.innerHTML ?? '');
			const file = path ? byName.get(basename(path)) : null;
			return { externalId: id(draft.sourceUrl || draft.name), draft, image: file ? files[file] : isUrl(url) ? async () => (await import('../images')).fetchImage(url) : null };
		})
	};
}

/* ─────────────── Cooklang: https://cooklang.org/docs/spec/ ─────────────── */

/** A quantity as Cooklang writes it: "2", "1/2", "2-3" (the lower), or words. */
function amount(raw: string): { quantity: number | null; words: string } {
	const s = raw.trim();
	const range = s.split(/\s*[-–]\s*/)[0];
	const m = range.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
	if (m && +m[3]) return { quantity: (m[1] ? +m[1] : 0) + +m[2] / +m[3], words: '' };
	const n = Number(range.replace(',', '.'));
	return range && Number.isFinite(n) && n > 0 ? { quantity: n, words: '' } : { quantity: null, words: s };
}

// A name in several words ends at its {braces} (a timer's may be empty); without braces it is the one word
// after the sign. A long name never holds another sign: in "@garlic and @onion{1}" the braces are the onion's.
const NAMED = String.raw`([^@#~{}\n]*?)\{([^{}]*)\}|([\p{L}\p{N}_-]+)`;
const ITEM = new RegExp(String.raw`([@#~])([?&+-]*)(?:${NAMED})(?:\(([^()]*)\))?`, 'gu');

export function cooklangRecipe(src: string, filename: string): RecipeDraft {
	let body = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	let meta: O = {};
	const front = body.match(/^\s*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
	if (front) {
		meta = parseFrontMatter(front[1]);
		body = body.slice(front[0].length);
	}
	body = between(body, '[-', '-]', () => '').replace(/^>>([^:\n]+):(.*)$/gm, (_, k, v) => { meta[k.trim()] = v.trim(); return ''; }).replace(/(^|[^-])--(?!-).*$/gm, '$1');
	const get = (...names: string[]) => {
		const k = Object.keys(meta).find((x) => names.includes(x.toLowerCase()));
		return k ? meta[k] : undefined;
	};
	const many = (v: unknown) => uniq(Array.isArray(v) ? v.map(String) : String(v ?? '').split(','));

	const ingredients: Ingredient[] = [];
	/** Where a food was first named in its section, for the times it's named again without an amount. */
	const named = new Map<string, number>();
	const steps: Step[] = [];
	const tools: string[] = [];
	const notes: Note[] = [];
	let section: string | null = null;
	let block: string[] = [];
	const flush = () => {
		const raw = block.join(' ').replace(/\\(?=\s|$)/g, '').replace(/\s+/g, ' ').trim();
		block = [];
		if (!raw) return;
		const uses: number[] = [];
		let seconds: number | null = null;
		const said = raw.replace(ITEM, (_whole, sign: string, mods: string, long: string | undefined, braces: string | undefined, short: string | undefined, prep: string | undefined) => {
			const name = (long ?? short ?? '').trim();
			const [q = '', unit = ''] = (braces ?? '').split('%').map((x) => x.trim());
			if (sign === '#') { if (name) tools.push(name); return name; }
			if (sign === '~') {
				const time = [q, unit].filter(Boolean).join(' ');
				seconds ??= findTimer(time);
				return time || name;
			}
			// "=" marks an amount that stays the same at any scale; ours all scale, so it is kept as words.
			const fixed = q.startsWith('=') ? [q.replace(/^=\s*/, ''), unit].filter(Boolean).join(' ') : null;
			const a = fixed == null ? amount(q) : { quantity: null, words: fixed };
			const ref = /^\.{0,2}\//.test(name) ? basename(name) : null;
			const food = ref ?? name;
			const place = JSON.stringify([section, food.toLowerCase()]);
			const same = q ? undefined : named.get(place);
			if (same !== undefined) uses.push(same);
			else {
				if (!named.has(place)) named.set(place, ingredients.length);
				uses.push(ingredients.length);
				ingredients.push({ section, quantity: a.quantity, unit: (fixed == null && unit) || null, food, note: [a.words, prep, mods.includes('?') && 'optional'].filter(Boolean).join(', ') || null, ...(ref ? { refName: ref } : {}) });
			}
			return food;
		});
		steps.push({ section, text: said, timerSeconds: seconds ?? findTimer(said), ...(uses.length ? { ingredients: [...new Set(uses)] } : {}) });
	};
	let note: string[] = [];
	const endNote = () => { if (note.length) notes.push({ title: '', text: note.join(' ') }); note = []; };
	for (const l of body.split('\n').map((x) => x.trim())) {
		if (l.startsWith('>')) { flush(); note.push(l.replace(/^>\s*/, '')); continue; }
		endNote();
		if (l.startsWith('=')) { flush(); section = trimEndOf(l.replace(/^=+/, ''), '=').trim() || null; }
		else if (!l) flush();
		else block.push(l);
	}
	flush();
	endNote();
	const serves = get('servings', 'serves', 'yield');
	const source = get('source', 'source.url', 'url');
	return {
		name: cleanText(get('title') ?? '') || basename(filename).replace(/\.cook$/i, '') || 'Untitled recipe',
		description: cleanText(get('description', 'introduction') ?? ''),
		sourceUrl: isUrl(source) ? source : null,
		// "2|4|8" lists the sizes a recipe comes in; the first is the one it's written for.
		...yieldOf(String(serves ?? '').split('|')[0]),
		prepMinutes: parseDuration(get('prep time', 'time.prep')), cookMinutes: parseDuration(get('cook time', 'time.cook')),
		totalMinutes: parseDuration(get('time', 'time required', 'duration', 'total time')),
		ingredients, steps, notes, tools: uniq(tools),
		tags: many(get('tags', 'tag')), categories: many(get('course', 'category'))
	};
}

const COOK = /\.cook$/i;
export const isCooklang = (files: Files) => byExt(files, COOK).length > 0;
/** Photos by what comes before any of the dots in their name: "Soup.jpg", or "Soup.1.jpg" for its first step. */
function photosByStem(files: Files) {
	const m = new Map<string, string>();
	for (const f of byExt(files, /\.(jpe?g|png|webp)$/i))
		for (let dot = f.lastIndexOf('.'), n = 0; dot > 0 && n < 20; dot = f.lastIndexOf('.', dot - 1), n++) {
			const stem = f.slice(0, dot);
			if (!m.has(stem)) m.set(stem, f);
		}
	return m;
}

export function cooklang(files: Files): ImportBundle {
	const photos = photosByStem(files);
	return {
		source: 'cooklang',
		recipes: each(byExt(files, COOK), function* (k): Generator<ImportedRecipe> {
			const stem = k.replace(COOK, '');
			const photo = photos.get(stem);
			yield { externalId: stem, draft: cooklangRecipe(text(files[k]), k), image: photo ? files[photo] : null };
		})
	};
}

/* ─────────────── MealMaster: plain text, many recipes to a file ─────────────── */

const MM_START = /^(?:MMMMM|-{5}).*meal-?master.*$/im;
export const isMealMaster = (src: string) => MM_START.test(src);

const MM_UNITS: Record<string, string> = {
	x: '', sm: 'small', md: 'medium', lg: 'large', cn: 'can', pk: 'package', pn: 'pinch', dr: 'drop', ds: 'dash', ct: 'carton', bn: 'bunch', sl: 'slice', ea: '',
	t: 'tsp', ts: 'tsp', T: 'tbsp', tb: 'tbsp', fl: 'fl oz', c: 'cup', pt: 'pint', qt: 'quart', ga: 'gallon', oz: 'oz', lb: 'lb', ml: 'ml', cb: '', cl: 'cl', dl: 'dl', l: 'l', mg: 'mg', cg: '', dg: '', g: 'g', kg: 'kg'
};
const MM_SIZE = new Set(['small', 'medium', 'large']);

/** Amount in the first 7 columns, unit in the next 2, then the food: "  1 1/2 c  Flour; sifted". */
const MM_ROW = /^([\d\s./]{7}) ([A-Za-z ]{2}) (\S.*)$/;
function mmIngredient(col: string, section: string | null): Ingredient | null {
	const m = col.match(MM_ROW);
	if (!m || (!m[1].trim() && !m[2].trim() && !/^\s{11}\S/.test(col))) return null;
	const code = m[2].trim();
	const unit = MM_UNITS[code] ?? MM_UNITS[code.toLowerCase()] ?? code;
	const [food, ...rest] = m[3].split(';').map((x) => x.trim());
	const size = MM_SIZE.has(unit) ? unit : null;
	return { section, quantity: amount(m[1]).quantity, unit: size ? null : unit || null, food, note: [size, ...rest].filter(Boolean).join(', ') || null, originalText: col.trim().replace(/\s+/g, ' ') };
}

export function mealMasterRecipe(src: string): RecipeDraft {
	const rows = src.replace(/\t/g, '        ').split(/\r\n?|\n/);
	const head = (k: string) => {
		const re = new RegExp(`^\\s*${k}\\s*:`, 'i');
		return rows.find((r) => re.test(r))?.replace(re, '').trim() ?? '';
	};
	const ingredients: Ingredient[] = [];
	const right: Ingredient[] = [];
	const steps: string[] = [];
	const stepSections: (string | null)[] = [];
	let section: string | null = null;
	let cooking = false;
	let para: string[] = [];
	const flush = () => { if (para.length) { steps.push(para.join(' ')); stepSections.push(cooking ? section : null); } para = []; };
	const add = (list: Ingredient[], col: string): boolean => {
		const more = /^\s{8,}-/.test(col) ? col.trim().replace(/^-+/, '').trim() : '';
		if (more && list.length) {
			const i = list[list.length - 1];
			if (i.note) i.note += ` ${more}`; else i.food = `${i.food} ${more}`;
			return true;
		}
		const i = mmIngredient(col, section);
		if (i) list.push(i);
		return !!i;
	};
	for (const r of rows.slice(rows.findIndex((x) => /^\s*(yield|servings)\s*:/i.test(x)) + 1)) {
		if (/^\s*(title|categories|yield|servings)\s*:/i.test(r)) continue;
		const rule = r.match(/^(?:MMMMM|-{5})-*/);
		if (rule) {
			const heading = trimEndOf(r.slice(rule[0].length), '-').trim();
			if (!heading) break;
			flush(); ingredients.push(...right.splice(0)); section = heading; continue;
		}
		if (!r.trim()) { flush(); continue; }
		if (!cooking) {
			// Two columns: the second starts at 41. All of the first comes before it.
			const left = r.slice(0, 41);
			const second = r.slice(41);
			if (!left.trim() && right.length && add(right, second)) continue;
			if (second.trim() && MM_ROW.test(second) && add(ingredients, left.trimEnd())) { add(right, second); continue; }
			if (add(ingredients, r)) continue;
		}
		if (!cooking) { cooking = true; ingredients.push(...right.splice(0)); if (ingredients.some((i) => i.section === section)) section = null; }
		para.push(r.trim());
	}
	flush();
	ingredients.push(...right);
	return {
		name: head('title') || 'Untitled recipe',
		...yieldOf(head('yield') || head('servings')),
		ingredients,
		steps: steps.map((s, n) => toStep(s.replace(/^\d+[.)]\s+/, ''), stepSections[n])),
		categories: uniq(head('categories').split(',')).filter((c) => !/^none$/i.test(c))
	};
}

export function mealMaster(src: string): ImportBundle {
	const starts = [...src.matchAll(new RegExp(MM_START.source, 'gim'))];
	return {
		source: 'mealmaster',
		recipes: starts.map((m, n): ImportItem => {
			const card = src.slice(m.index + m[0].length, starts[n + 1]?.index);
			const draft = mealMasterRecipe(card);
			// These files hold thousands of cards from many cooks, and "Banana Bread" is in most of them: a card is
			// known by what it says, not its title, so the same card met twice is still one recipe.
			const print = createHash('sha256').update(card.replace(/\s+/g, ' ').trim()).digest('base64url').slice(0, 12);
			return draft.ingredients.length || draft.steps.length ? { externalId: `${draft.name} ${print}`, draft } : { failed: `${draft.name}: no ingredients or steps found` };
		})
	};
}
