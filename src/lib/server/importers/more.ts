/**
 * Chowdown, Copy Me That, Recipe Keeper, My Recipe Box and Cook'n.
 * Formats follow the Mealie migrators these were ported from.
 */
import { parse as parseHtml, type HTMLElement } from 'node-html-parser';
import { cleanText, parseDuration, parseIngredient, parseServings } from '$lib/parse';
import type { Ingredient, Note, Nutrition, RecipeDraft, Step } from '$lib/types';
import type { ImportBundle, ImportedRecipe, ImportItem } from './types';
import { contentId, identify } from './identity';
import { parseCsv } from './others';
import { firstBy, groupRows, lines, outermost, toStep, uniq } from './shared';
import { allowance, basename, dirname, text, unzip, zipNames, type Files } from './zip';

type O = Record<string, any>;

const ingredient = (line: string, section: string | null = null): Ingredient => ({ ...parseIngredient(line), section });
const rating = (v: unknown) => {
	const n = parseFloat(String(v ?? ''));
	return Number.isFinite(n) && n > 0 ? Math.min(5, n) : null;
};
const isUrl = (s: unknown): boolean => typeof s === 'string' && /^https?:\/\//i.test(s.trim());
/** Lazily download a remote photo; images.ts pulls in the database so it's loaded on demand. */
const remoteImage = (url: string) => async () => (await import('../images')).fetchImage(url);
/** Join a relative path from an export onto a directory, refusing to climb out of the archive. */
function inArchive(files: Files, dir: string, rel: string): Uint8Array | null {
	const parts: string[] = [];
	for (const p of (dir + rel.replace(/^\.?\//, '')).split('/')) {
		if (!p || p === '.') continue;
		if (p === '..') {
			if (!parts.length) return null;
			parts.pop();
		} else parts.push(p);
	}
	return files[parts.join('/')] ?? null;
}
const htmlFiles = (files: Files) => Object.keys(files).filter((k) => /\.html?$/i.test(k));

/* ─────────────── Chowdown: Jekyll site, _recipes/*.md with YAML front matter ─────────────── */

/** Just enough YAML for Jekyll front matter: scalars, quoted strings, block and inline lists, | and > blocks. */
export function parseFrontMatter(src: string): O {
	const out: O = {};
	const rows = src.replace(/\r\n?/g, '\n').split('\n');
	const scalar = (v: string): string => {
		v = v.trim();
		if (/^".*"$/.test(v)) return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n');
		if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
		const comment = v.search(/\s#/);
		return comment < 0 ? v : v.slice(0, comment).trimEnd();
	};
	for (let i = 0; i < rows.length; i++) {
		const m = rows[i].match(/^([A-Za-z_][\w-]*)\s*:(?:\s([\s\S]*))?$/);
		if (!m) continue;
		const [, key, rawVal = ''] = m;
		const val = rawVal.trim();
		if (/^[|>][-+]?$/.test(val)) {
			const block: string[] = [];
			while (i + 1 < rows.length && (/^\s+/.test(rows[i + 1]) || !rows[i + 1].trim())) block.push(rows[++i].trim());
			out[key] = val[0] === '>' ? block.join(' ').replace(/\s+/g, ' ').trim() : block.join('\n').trim();
		} else if (/^\[.*\]$/.test(val)) {
			out[key] = val.slice(1, -1).split(',').map(scalar).filter(Boolean);
		} else if (val && !val.startsWith('#')) {
			out[key] = scalar(val);
		} else {
			const items: string[] = [];
			while (i + 1 < rows.length) {
				const next = rows[i + 1];
				const li = next.match(/^\s*-\s([\s\S]*)$/) ?? next.match(/^\s*-()$/);
				if (li) {
					items.push(scalar(li[1]));
					i++;
				} else if (!next.trim() || /^\s+\S/.test(next)) {
					// blank line or a wrapped continuation of the previous item
					if (next.trim() && items.length) items[items.length - 1] += ' ' + next.trim();
					i++;
				} else break;
			}
			out[key] = items.filter(Boolean);
		}
	}
	return out;
}

/** Split a Jekyll file into front matter and body (Mealie treats the body as the description). */
function splitJekyll(src: string): { data: O; body: string } {
	const m = src.replace(/^﻿/, '').replace(/\r\n?/g, '\n').match(/^\s*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/);
	if (!m) return { data: parseFrontMatter(src), body: '' };
	return { data: parseFrontMatter(m[1]), body: m[2].trim() };
}

const markdownToText = (s: string) =>
	s.replace(/!\[[^[\]]*\]\([^[)\n]*\)/g, '').replace(/\[([^[\]]+)\]\([^[)\n]*\)/g, '$1').replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, '$1').trim();

const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v.trim() ? lines(v) : []);

export const isChowdown = (files: Files) => Object.keys(files).some((k) => /(^|\/)_recipes\/[^/]+\.(md|markdown)$/i.test(k));

export function chowdownRecipe(data: O, body: string, components: Map<string, O> = new Map()): RecipeDraft {
	const ingredients: Ingredient[] = asList(data.ingredients).map((l) => ingredient(l));
	const steps: Step[] = asList(data.directions).map((t) => toStep(t.replace(/^\d+[.)]\s*/, '')));
	// Chowdown recipes can be built from components (_components/*.md), e.g. a pizza from dough + sauce.
	for (const c of new Set(asList(data.components))) {
		const comp = components.get(c.trim().toLowerCase());
		if (!comp) {
			ingredients.push({ food: c, refName: c });
			continue;
		}
		const section = String(comp.title ?? c);
		ingredients.push(...asList(comp.ingredients).map((l) => ingredient(l, section)));
		steps.push(...asList(comp.directions).map((t) => toStep(t.replace(/^\d+[.)]\s*/, ''), section)));
	}
	const yieldRaw = data.yield ?? data.servings ?? data.serves ?? null;
	return {
		name: cleanText(data.title ?? data.name ?? '') || 'Untitled recipe',
		description: markdownToText(body || String(data.description ?? '')),
		sourceUrl: isUrl(data.source) ? data.source : isUrl(data.sourceurl) ? data.sourceurl : isUrl(data.url) ? data.url : null,
		prepMinutes: parseDuration(data.prep ?? data.prepTime ?? data.preptime),
		cookMinutes: parseDuration(data.cook ?? data.cookTime ?? data.cooktime),
		totalMinutes: parseDuration(data.time ?? data.totalTime ?? data.totaltime),
		servings: parseServings(yieldRaw),
		yieldText: yieldRaw != null && /\D/.test(String(yieldRaw)) ? String(yieldRaw) : null,
		ingredients,
		steps,
		// Mealie title-cases Chowdown's comma-separated tags; keep the author's casing.
		tags: uniq(Array.isArray(data.tags) ? data.tags.map(String) : String(data.tags ?? '').split(',')),
		categories: uniq(asList(data.categories ?? data.category))
	};
}

export function chowdown(files: Files): ImportBundle {
	const keys = Object.keys(files);
	const components = new Map<string, O>();
	for (const k of keys.filter((k) => /(^|\/)_components\/[^/]+\.(md|markdown)$/i.test(k))) {
		const { data } = splitJekyll(text(files[k]));
		const slug = basename(k).replace(/\.\w+$/, '');
		if (data.title) components.set(String(data.title).toLowerCase(), data);
		components.set(slug.toLowerCase(), data);
	}
	function* recipes(): Generator<ImportItem> {
		for (const k of keys.filter((k) => /(^|\/)_recipes\/[^/]+\.(md|markdown)$/i.test(k))) {
			const slug = basename(k).replace(/\.\w+$/, '');
			try {
				const { data, body } = splitJekyll(text(files[k]));
				const root = dirname(k).replace(/_recipes\/$/, '');
				const img = typeof data.image === 'string' ? data.image.trim() : '';
				const image = !img ? null : isUrl(img) ? remoteImage(img) : inArchive(files, root, `images/${img.replace(/^\/?images\//, '')}`) ?? inArchive(files, root, img);
				yield { externalId: slug, slug, draft: chowdownRecipe(data, body, components), image };
			} catch (e) {
				yield { failed: `${slug}: ${(e as Error).message}` };
			}
		}
	}
	return { source: 'chowdown', recipes: recipes() };
}

/* ─────────────── Copy Me That: one recipes.html with a div.recipe each, images/ beside it ─────────────── */

export function isCopyMeThat(files: Files) {
	return htmlFiles(files).some((k) => {
		const t = text(files[k].subarray(0, 4096));
		return /copymethat/i.test(t) || (/class\s*=\s*"recipe"/.test(t) && /id\s*=\s*"recipeIngredients"/.test(text(files[k])));
	});
}

const textIn = (el: HTMLElement | null | undefined) => (el ? cleanText(el.text.replace(/\s+/g, ' ')) : '');

export function copyMeThatRecipe(div: HTMLElement): { draft: RecipeDraft; image: string | null; rating: number | null; favorite: boolean; madeIt: boolean } {
	const byId = (id: string) => div.querySelector(`#${id}`);

	const ingredients: Ingredient[] = [];
	let section: string | null = null;
	const items = (id: string) => outermost(byId(id)?.querySelectorAll('li') ?? []);
	for (const li of items('recipeIngredients')) {
		const t = textIn(li);
		if (!t) continue;
		if (li.classList.contains('recipeIngredient_subheader')) section = t.replace(/:$/, '');
		else if (li.classList.contains('recipeIngredient_note')) ingredients.push({ section, note: t });
		else if (!li.classList.contains('recipeIngredient_spacer')) ingredients.push(ingredient(t, section));
	}

	const steps: Step[] = [];
	section = null;
	for (const li of items('recipeInstructions')) {
		const t = textIn(li);
		if (!t) continue;
		if (li.classList.contains('instruction_subheader')) section = t.replace(/:$/, '');
		else steps.push(toStep(t.replace(/^\d+[.)]\s*/, ''), section));
	}

	const notes: Note[] = items('recipeNotes').map(textIn).filter(Boolean).map((t) => ({ title: '', text: t }));
	const yieldText = textIn(byId('recipeYield')) || textIn(byId('servings')).replace(/^servings:\s*/i, '');
	const link = byId('original_link');
	const href = link?.getAttribute('href') ?? textIn(link);
	return {
		draft: {
			name: textIn(byId('name')) || 'Untitled recipe',
			description: textIn(byId('description')),
			sourceUrl: isUrl(href) ? href.trim() : null,
			prepMinutes: parseDuration(textIn(byId('prepTime'))),
			cookMinutes: parseDuration(textIn(byId('cookTime'))),
			totalMinutes: parseDuration(textIn(byId('totalTime'))),
			servings: parseServings(yieldText),
			yieldText: yieldText && /\D/.test(yieldText) ? yieldText : null,
			ingredients,
			steps,
			notes,
			tags: uniq(div.querySelectorAll('.recipeCategory').map(textIn).filter((t) => !/^tags:/i.test(t)))
		},
		image: div.querySelector('img.recipeImage')?.getAttribute('src') ?? null,
		rating: rating(textIn(byId('ratingValue'))),
		favorite: !!byId('starred'),
		madeIt: !!byId('made_this')
	};
}

/** Copy Me That writes `id = "name"`; normalise attribute spacing inside tags so the parser is happy. */
const tidyAttrs = (html: string) => html.replace(/<[^<>]+>/g, (tag) => tag.replace(/(?<!\s)\s*=\s*(?=["'])/g, '='));

export function copyMeThat(files: Files): ImportBundle {
	function* recipes(): Generator<ImportItem> {
		for (const k of htmlFiles(files)) {
			const root = parseHtml(tidyAttrs(text(files[k])));
			const dir = dirname(k);
			const found: ReturnType<typeof copyMeThatRecipe>[] = [];
			for (const div of outermost(root.querySelectorAll('div.recipe'))) {
				try {
					found.push(copyMeThatRecipe(div));
				} catch (e) {
					yield { failed: `Couldn't read a recipe in ${basename(k)}: ${(e as Error).message}` };
				}
			}
			const ids = identify(found.map((r) => ({ draft: r.draft, link: r.draft.sourceUrl })));
			for (const [n, r] of found.entries()) {
				yield {
					...ids[n],
					draft: r.draft,
					image: r.image ? (isUrl(r.image) ? remoteImage(r.image) : inArchive(files, dir, r.image)) : null,
					rating: r.rating,
					favorite: r.favorite,
					journal: r.madeIt ? [{ kind: 'made', subject: 'Made it', body: 'Marked “I made this” in Copy Me That', at: null }] : []
				};
			}
		}
	}
	return { source: 'copymethat', recipes: recipes() };
}

/* ─────────────── Recipe Keeper: recipes.html, one div.recipe-details per recipe, microdata itemprops ─────────────── */

export function isRecipeKeeper(files: Files) {
	return htmlFiles(files).some((k) => /class="recipe-details"/.test(text(files[k].subarray(0, 8192))));
}

const RK_NUTRITION: [string, keyof Nutrition, string][] = [
	['Calories', 'calories', ''], ['TotalFat', 'fat', 'g'], ['SaturatedFat', 'saturatedFat', 'g'], ['Cholesterol', 'cholesterol', 'mg'],
	['Sodium', 'sodium', 'mg'], ['TotalCarbohydrate', 'carbohydrate', 'g'], ['DietaryFiber', 'fiber', 'g'], ['Sugars', 'sugar', 'g'], ['Protein', 'protein', 'g']
];

export function recipeKeeperRecipe(div: HTMLElement): { id: string | null; draft: RecipeDraft; images: string[]; rating: number | null; favorite: boolean } {
	const props = (name: string) => outermost(div.querySelectorAll(`[itemprop="${name}"]`));
	const val = (el: HTMLElement) => (el.tagName === 'META' ? cleanText(el.getAttribute('content') ?? '') : textIn(el));
	const one = (name: string) => {
		const el = props(name)[0];
		return el ? val(el) : '';
	};
	const all = (name: string) => uniq(props(name).map(val));
	const paras = (name: string) => {
		const el = props(name)[0];
		if (!el) return [];
		const ps = outermost(el.querySelectorAll('p'));
		return (ps.length ? ps.map(textIn) : lines(el.text).map(cleanText)).filter(Boolean);
	};

	let section: string | null = null;
	const ingredients: Ingredient[] = [];
	for (const l of paras('recipeIngredients')) {
		// Recipe Keeper has no ingredient groups; people type "For the sauce:" lines
		if (/^[^\d]{2,40}:$/.test(l)) section = l.replace(/:$/, '');
		else ingredients.push(ingredient(l, section));
	}
	const steps = paras('recipeDirections').map((t) => toStep(t.replace(/^\d+[.)]\s*/, '')));
	const notes = paras('recipeNotes').map((t) => t.replace(/^\d+[.)]\s*/, ''));

	const nutrition: Nutrition = {};
	for (const [key, field, unit] of RK_NUTRITION) {
		const v = one(`recipeNut${key}`);
		if (v && parseFloat(v) > 0) nutrition[field] = /^[\d.]+$/.test(v) && unit ? `${v} ${unit}` : v;
	}

	const sourceEl = props('recipeSource')[0];
	const href = sourceEl?.querySelector('a')?.getAttribute('href') ?? (sourceEl ? textIn(sourceEl) : '');
	const yieldText = one('recipeYield');
	const prep = parseDuration(one('prepTime'));
	const cook = parseDuration(one('cookTime'));
	return {
		id: one('recipeId') || null,
		draft: {
			name: one('name') || 'Untitled recipe',
			description: '',
			sourceUrl: isUrl(href) ? href.trim() : null,
			prepMinutes: prep,
			cookMinutes: cook,
			totalMinutes: prep || cook ? (prep ?? 0) + (cook ?? 0) : null,
			servings: parseServings(yieldText),
			yieldText: yieldText && /\D/.test(yieldText) ? yieldText : null,
			ingredients,
			steps,
			notes: [
				...(notes.length ? [{ title: '', text: notes.join('\n') }] : []),
				...(!isUrl(href) && href ? [{ title: 'Source', text: href }] : [])
			],
			nutrition: Object.keys(nutrition).length ? nutrition : null,
			// Same mapping as Mealie: courses (and collections) become tags, categories stay categories.
			tags: uniq([...all('recipeCourse'), ...all('recipeCollection')]),
			categories: all('recipeCategory')
		},
		images: div
			.querySelectorAll('img')
			.filter((i) => /^photo\d+$/.test(i.getAttribute('itemprop') ?? '') || i.classList.contains('recipe-photo'))
			.map((i) => i.getAttribute('src') ?? '')
			.filter(Boolean),
		rating: rating(one('recipeRating')),
		favorite: /^true$/i.test(one('recipeIsFavourite'))
	};
}

export function recipeKeeper(files: Files): ImportBundle {
	function* recipes(): Generator<ImportItem> {
		for (const k of htmlFiles(files)) {
			const root = parseHtml(text(files[k]));
			const dir = dirname(k);
			for (const div of outermost(root.querySelectorAll('div.recipe-details'))) {
				let r;
				try {
					r = recipeKeeperRecipe(div);
				} catch (e) {
					yield { failed: `Couldn't read a recipe in ${basename(k)}: ${(e as Error).message}` };
					continue;
				}
				const image = r.images.map((src) => inArchive(files, dir, src)).find(Boolean) ?? null;
				yield { ...(r.id ? { externalId: r.id } : { externalId: contentId(r.draft), formerIds: [r.draft.name] }), draft: r.draft, image, rating: r.rating, favorite: r.favorite };
			}
		}
	}
	return { source: 'recipekeeper', recipes: recipes() };
}

/* ─────────────── My Recipe Box: a CSV with camelCase headers ─────────────── */

/** More columns than any export has. */
const MAX_COLUMNS = 200;

const MRB_HEADERS = ['title', 'preparationtime', 'cookingtime', 'ingredients', 'instructions', 'originalpicture'];

export function isMyRecipeBox(csvText: string) {
	const header = csvText.replace(/^﻿/, '').split(/\r?\n/, 1)[0].toLowerCase().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
	return MRB_HEADERS.filter((h) => header.includes(h)).length >= 4;
}

const MRB_NUTRITION: Record<string, keyof Nutrition> = {
	calories: 'calories', carbohydrate: 'carbohydrate', carbohydrates: 'carbohydrate', protein: 'protein', fat: 'fat',
	saturatedfat: 'saturatedFat', sodium: 'sodium', fiber: 'fiber', sugar: 'sugar', cholesterol: 'cholesterol'
};

export function myRecipeBoxNutrition(s: string): Nutrition | null {
	const out: Nutrition = {};
	for (const l of lines(s)) {
		const i = l.indexOf(':');
		if (i < 0) continue;
		const key = MRB_NUTRITION[l.slice(0, i).trim().toLowerCase().replace(/\s+/g, '')];
		const v = l.slice(i + 1).trim();
		if (key && v) out[key] = v;
	}
	return Object.keys(out).length ? out : null;
}

export function myRecipeBoxRecipe(row: Record<string, string>): RecipeDraft {
	const g = (k: string) => (row[k.toLowerCase()] ?? '').trim();
	let source = g('source');
	const video = g('video');
	const notes: Note[] = [];
	if (g('notes')) notes.push({ title: '', text: g('notes') });
	if (video && !source) source = video;
	else if (video) notes.push({ title: 'Video', text: video });
	const nutrition = myRecipeBoxNutrition(g('nutrition'));
	const servingSize = lines(g('nutrition')).find((l) => /^serving\s*size\s*:/i.test(l));
	if (servingSize && nutrition) notes.push({ title: 'Nutrition', text: `Serving size: ${servingSize.replace(/^[^:]*:\s*/, '')}` });
	const prep = parseDuration(g('preparationTime'));
	const cook = parseDuration(g('cookingTime'));
	const inactive = parseDuration(g('inactiveTime'));
	const total = parseDuration(g('totalTime')) ?? (prep || cook || inactive ? (prep ?? 0) + (cook ?? 0) + (inactive ?? 0) : null);
	const quantity = g('quantity');
	let section: string | null = null;
	const ingredients: Ingredient[] = [];
	for (const l of lines(g('ingredients'))) {
		if (/^[^\d]{2,40}:$/.test(l)) section = l.replace(/:$/, '');
		else ingredients.push(ingredient(l, section));
	}
	return {
		name: g('title') || 'Untitled recipe',
		description: cleanText(g('description')),
		sourceUrl: isUrl(source) ? source : null,
		prepMinutes: prep,
		cookMinutes: cook,
		totalMinutes: total,
		servings: parseServings(quantity),
		yieldText: quantity && /\D/.test(quantity) ? quantity : null,
		ingredients,
		steps: lines(g('instructions')).map((t) => toStep(t.replace(/^\d+[.)]\s*/, ''))),
		notes,
		nutrition,
		categories: uniq(g('categories').split(';')),
		tags: uniq(g('tags').split(';'))
	};
}

export function myRecipeBox(src: string): ImportBundle {
	const [header, ...rows] = parseCsv(src.replace(/^﻿/, ''));
	const h = header.slice(0, MAX_COLUMNS).map((x) => x.trim().toLowerCase());
	if (!h.includes('title')) throw new Error('My Recipe Box CSV needs a "title" column');
	const found = rows.map((cells) => {
		const row: Record<string, string> = {};
		h.forEach((k, i) => k && (row[k] = cells[i] ?? ''));
		return { row, draft: myRecipeBoxRecipe(row) };
	});
	const ids = identify(found.map(({ draft }) => ({ draft, link: draft.sourceUrl })));
	return {
		source: 'myrecipebox',
		recipes: found.map(({ row, draft }, n) => {
			const pic = (row.originalpicture ?? '').trim();
			return {
				...ids[n],
				draft,
				image: isUrl(pic) ? remoteImage(pic) : null,
				rating: rating(row.rating),
				favorite: /^(true|1|yes)$/i.test((row.favorite ?? '').trim())
			} satisfies ImportedRecipe;
		})
	};
}

/* ─────────────── Cook'n: zip of temp_*.dsv tables (or a zip of such zips), media files named by id ─────────────── */

const COOKN_KEY = /(^|\/)temp_recipe\.dsv$/;

export function isCookn(files: Files) {
	const keys = Object.keys(files);
	if (keys.some((k) => COOKN_KEY.test(k))) return true;
	return keys.some((k) => k.endsWith('.zip') && zipNames(files[k]).some((n) => COOKN_KEY.test(n)));
}

type Table = Record<string, string>[];

/** Cook'n's "DSV": fields split by `||||`, rows by `!@#%^&*()`, first row is the header. */
export function parseDsv(src: string): Table {
	const rows = src.replace(/^﻿/, '').trim().split('!@#%^&*()');
	const header = rows[0].split('||||', MAX_COLUMNS).map((h) => h.trim());
	return rows
		.slice(1)
		.filter((r) => r.trim())
		.map((r) => {
			const cells = r.split('||||', MAX_COLUMNS);
			const o: Record<string, string> = {};
			header.forEach((h, i) => {
				const v = cells[i] ?? '';
				o[h] = v === '[null]' ? '' : v;
			});
			return o;
		});
}

/** Cook'n's free-text instructions: numbered/bulleted lists, or one step per line; short title lines before a numbered list become sections. */
export function cooknSteps(src: string): Step[] {
	const ls = src.split(/\r\n?|\n/).map((l) => l.trim());
	// The line after each one that says something.
	const nextOf: (string | undefined)[] = [];
	for (let i = ls.length - 1, next: string | undefined; i >= 0; i--) {
		nextOf[i] = next;
		next = ls[i] || next;
	}
	const steps: Step[] = [];
	let section: string | null = null;
	let current: string[] | null = null;
	const flush = () => {
		if (current?.length) steps.push(toStep(current.join(' '), section));
		current = null;
	};
	const listItem = (l: string) => l.match(/^(?:\d+[.)-]|[-*•])\s*([\s\S]*)$/);
	for (let i = 0; i < ls.length; i++) {
		const l = ls[i];
		if (!l) {
			flush();
			continue;
		}
		const m = listItem(l);
		if (m) {
			flush();
			current = [m[1]];
			continue;
		}
		const next = nextOf[i];
		if (l.length <= 60 && !/[.!?]$/.test(l) && next && listItem(next)) {
			flush();
			section = /^(instructions|directions|method|steps|preparation)\s*:?$/i.test(l) ? null : l.replace(/:$/, '');
			continue;
		}
		if (current) current.push(l);
		else steps.push(toStep(l, section));
	}
	flush();
	return steps.filter((s) => s.text);
}

function decode(bytes: Uint8Array, charset: string): string {
	try {
		return new TextDecoder(charset, { fatal: charset === 'utf-8' }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

/** The files of an archive by their names in lower case. */
const namesIn = (files: Files) => firstBy(Object.keys(files), (k) => k.toLowerCase());

const EXT: Record<string, string> = { jpeg: 'jpg', 'svg+xml': 'svg' };

export function cooknBook(files: Files, dir: string, warnings: string[], names = namesIn(files)): ImportItem[] {
	const charsetFile = files[`${dir}cp1252`];
	const charset = charsetFile && /1252/.test(text(charsetFile)) ? 'windows-1252' : 'utf-8';
	const table = (name: string): Table => {
		const key = names.get(`${dir}${name}.dsv`.toLowerCase());
		return key ? parseDsv(decode(files[key], charset)) : [];
	};
	const index = (t: Table, col = 'ID') => new Map(t.map((r) => [r[col], r]));
	const groupBy = (t: Table, col: string) => groupRows(t, (r) => r[col]);

	const desc = index(table('temp_recipe_desc'));
	const chapters = index(table('temp_chapter_desc'));
	const books = index(table('temp_cookBook_desc'));
	const units = index(table('temp_unit'));
	const foods = index(table('temp_food'));
	const brands = index(table('temp_brand'));
	const media = groupBy(table('temp_media'), 'ENTITY_ID');
	const ingredientsBy = groupBy(table('temp_ingredient'), 'PARENT_ID');

	const out: ImportItem[] = [];
	for (const r of index(table('temp_recipe')).values()) {
		const id = r.ID;
		const d = desc.get(id) ?? {};
		const chapter = chapters.get(d.PARENT ?? '') ?? {};
		const book = books.get(chapter.PARENT ?? '') ?? {};
		const name = cleanText(d.TITLE) || 'Untitled recipe';
		try {
			const rows = [...(ingredientsBy.get(id) ?? [])].sort((a, b) => parseFloat(a.DISPLAY_ORDER || '0') - parseFloat(b.DISPLAY_ORDER || '0'));
			const ingredients: Ingredient[] = [];
			let section: string | null = null;
			for (const i of rows) {
				const amount = (i.AMOUNT_QTY_STRING ?? '').trim();
				const unitRow = units.get(i.AMOUNT_UNIT) ?? {};
				const foodRow = foods.get(i.INGREDIENT_FOOD_ID) ?? {};
				const sub = i.INGREDIENT_RECIPE_ID ? desc.get(i.INGREDIENT_RECIPE_ID)?.TITLE : null;
				const pre = (i.PRE_QUALIFIER ?? '').trim().replace(/,$/, '');
				const post = (i.POST_QUALIFIER ?? '').trim().replace(/^,\s*|,$/g, '');
				const brand = brands.get(i.BRAND_ID)?.NAME ?? '';
				// AMOUNT_QTY is a float32 (1 1/3 → 1.3333333730697632), so prefer the typed string.
				const fromString = amount && amount !== '0' ? parseIngredient(`${amount} x`) : null;
				const qtyNum = Math.round(parseFloat(i.AMOUNT_QTY) * 1e4) / 1e4;
				const quantity = fromString?.food === 'x' && fromString.quantity ? fromString.quantity : Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : null;
				if (!unitRow.NAME && !foodRow.NAME && !sub) {
					// A text-only line: Cook'n keeps headings ("Vanilla Cream Sauce") and separators ("_") as
					// ingredients with no food, the words in the amount box or the qualifiers.
					const line = [amount === '0' ? '' : amount, pre, post].filter(Boolean).join(' ').trim();
					if (!/[\p{L}\p{N}]/u.test(line)) continue;
					if (!/\d/.test(line) && line.length <= 60) section = line.replace(/:$/, '');
					else ingredients.push({ ...parseIngredient(line), section });
					continue;
				}
				const unit = (quantity && quantity > 1 && unitRow.PLURAL_NAME ? unitRow.PLURAL_NAME : unitRow.NAME) || null;
				const food = sub || (quantity && quantity > 1 && foodRow.PLURAL_NAME ? foodRow.PLURAL_NAME : foodRow.NAME) || null;
				const note = [pre, post].filter(Boolean).join(', ') || null;
				const originalText = [amount !== '0' ? amount : '', unitRow.NAME, pre, foodRow.NAME ?? sub, post, brand].filter(Boolean).join(' ');
				if (!food) {
					ingredients.push({ ...parseIngredient(originalText), section });
					continue;
				}
				ingredients.push({ section, quantity, unit, food, note, originalText: originalText || null, ...(sub ? { refName: sub } : {}) });
			}

			// The recipe's own photo; media files are named by their id, usually without an extension.
			let image: Uint8Array | null = null;
			for (const m of media.get(id) ?? []) {
				if (m.MEDIA_TYPE && m.MEDIA_TYPE !== 'IMAGE') continue;
				const ext = (m.MEDIA_CONTENT_TYPE ?? '').split('/')[1] ?? '';
				image = inArchive(files, dir, m.ID) ?? (ext ? inArchive(files, dir, `${m.ID}.${EXT[ext] ?? ext}`) ?? inArchive(files, dir, `${m.ID}.${ext}`) : null);
				if (image) break;
			}

			const prep = parseDuration(r.PREPTIME_STRING) ?? parseDuration(Number(r.PREPTIME) || null);
			const cook = parseDuration(r.COOKTIME_STRING) ?? parseDuration(Number(r.COOKTIME) || null);
			const serves = (r.SERVES ?? '').trim();
			const yieldText = (r.YIELD ?? '').trim();
			out.push({
				externalId: id,
				draft: {
					name,
					description: cleanText(d.DESCRIPTION ?? ''),
					prepMinutes: prep,
					cookMinutes: cook,
					totalMinutes: prep || cook ? (prep ?? 0) + (cook ?? 0) : null,
					servings: parseServings(serves) ?? parseServings(yieldText),
					yieldText: yieldText || (serves && /\D/.test(serves) ? serves : null),
					ingredients,
					steps: cooknSteps(r.INSTRUCTIONS ?? ''),
					categories: uniq([chapter.TITLE ?? '']),
					tags: uniq([book.TITLE ?? ''])
				},
				image
			});
		} catch (e) {
			out.push({ failed: `${name}: ${(e as Error).message}` });
		}
	}
	if (!out.length) warnings.push(`No recipes found in Cook'n export${dir ? ` ${dir}` : ''}`);
	return out;
}

export function cookn(files: Files): ImportBundle {
	const warnings: string[] = [];
	function* recipes(): Generator<ImportItem> {
		const names = namesIn(files);
		for (const k of Object.keys(files).filter((k) => COOKN_KEY.test(k))) yield* cooknBook(files, dirname(k), warnings, names);
		const left = allowance(files);
		for (const k of Object.keys(files).filter((k) => k.endsWith('.zip'))) {
			if (!zipNames(files[k]).some((n) => COOKN_KEY.test(n))) continue;
			const inner = unzip(files[k], left);
			const innerNames = namesIn(inner);
			for (const ik of Object.keys(inner).filter((x) => COOKN_KEY.test(x))) yield* cooknBook(inner, dirname(ik), warnings, innerNames);
		}
	}
	return { source: 'cookn', recipes: recipes(), warnings };
}
