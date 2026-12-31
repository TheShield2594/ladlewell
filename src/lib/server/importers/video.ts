/**
 * Recipes from cooking videos: YouTube (watch links, youtu.be, Shorts), TikTok and Instagram (posts, reels).
 *
 * A video page has no recipe markup, so the recipe comes from, in order:
 * 1. the description, when it lists the ingredients (read like pasted text);
 * 2. a recipe page the description links to (a blog with schema.org markup);
 * 3. with an AI provider, the title, description and, on YouTube, the captions (what's said in the video).
 * The video stays the recipe's source, its thumbnail the photo.
 */
import { env } from '$env/dynamic/private';
import { parse as parseHtml } from 'node-html-parser';
import type { RecipeDraft } from '$lib/types';
import { download } from '../outbound';
import { isIngredientsHeading, parseRecipeText } from '../text-recipe';
import { aiEnabled, recipeFromText } from '../ai';
import { scrapeUrl } from './schemaorg';
import { trimLink } from '$lib/share-target';

export type Platform = 'youtube' | 'tiktok' | 'instagram';

export interface VideoInfo {
	title: string;
	description: string;
	thumbnail: string | null;
	/** What's said in the video, when captions could be read */
	transcript?: string;
	/** Reads the captions when they're needed (only for AI) */
	loadTranscript?: () => Promise<string | undefined>;
}

/** Which platform a link is a video on, and its id where the link carries one. Null: not a video link. */
export function videoSource(raw: string): { platform: Platform; id: string | null } | null {
	let u: URL;
	try {
		u = new URL(raw);
	} catch {
		return null;
	}
	const host = u.hostname.replace(/^(www|m|music|vm|vt)\./, '');
	if (host === 'youtu.be') return { platform: 'youtube', id: u.pathname.slice(1).split('/')[0] || null };
	if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
		const id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)/)?.[1] ?? null;
		return id ? { platform: 'youtube', id } : null;
	}
	if (host === 'tiktok.com') {
		// Share links (vm.tiktok.com/…, tiktok.com/t/…) redirect to the video.
		const short = /^(vm|vt)\./.test(u.hostname) || u.pathname.startsWith('/t/');
		return short || /\/(video|photo)\/\d+/.test(u.pathname) ? { platform: 'tiktok', id: u.pathname.match(/\/(?:video|photo)\/(\d+)/)?.[1] ?? null } : null;
	}
	if (host === 'instagram.com') {
		const id = u.pathname.match(/^\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/)?.[1];
		return id ? { platform: 'instagram', id } : null;
	}
	return null;
}

/* ---------- reading the platforms ---------- */

const BROWSER = {
	'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
	'accept-language': 'en-US,en;q=0.8'
};

async function getText(url: string, headers: Record<string, string> = {}) {
	const res = await download(url, { headers: { ...BROWSER, ...headers }, maxBytes: 8 * 1024 * 1024, timeoutMs: 20_000 });
	return { ok: res.ok, status: res.status, text: res.body.toString('utf8') };
}

/** The JSON object that starts right after `marker` in a page's script. */
export function jsonAfter(html: string, marker: string): Record<string, any> | null {
	const at = html.indexOf(marker);
	if (at < 0) return null;
	const start = html.indexOf('{', at + marker.length);
	if (start < 0) return null;
	// Walk to the matching brace, minding strings.
	let depth = 0;
	let inString = false;
	for (let i = start; i < html.length; i++) {
		const c = html[i];
		if (inString) {
			if (c === '\\') i++;
			else if (c === '"') inString = false;
		} else if (c === '"') inString = true;
		else if (c === '{') depth++;
		else if (c === '}' && --depth === 0) {
			try {
				return JSON.parse(html.slice(start, i + 1));
			} catch {
				return null;
			}
		}
	}
	return null;
}

const meta = (html: string, prop: string) => {
	const root = parseHtml(html);
	return root.querySelector(`meta[property="${prop}"]`)?.getAttribute('content') ?? root.querySelector(`meta[name="${prop}"]`)?.getAttribute('content') ?? null;
};

/** Title, description, thumbnail and caption track from a YouTube watch page. */
export function youtubeFromHtml(html: string): (VideoInfo & { captionUrl: string | null }) | null {
	const player = jsonAfter(html, 'ytInitialPlayerResponse =') ?? jsonAfter(html, 'ytInitialPlayerResponse=');
	const d = player?.videoDetails;
	if (!d?.title) return null;
	const thumbs: { url: string; width?: number }[] = d.thumbnail?.thumbnails ?? [];
	const tracks: { baseUrl: string; languageCode?: string; kind?: string }[] = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
	// Captions written by people first, then English, then whatever there is.
	const track = [...tracks].sort((a, b) => Number(a.kind === 'asr') - Number(b.kind === 'asr') || Number(!a.languageCode?.startsWith('en')) - Number(!b.languageCode?.startsWith('en')))[0];
	return {
		title: d.title,
		description: d.shortDescription ?? '',
		thumbnail: thumbs.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? null,
		captionUrl: track?.baseUrl ?? null
	};
}

/** The words of a YouTube caption track (json3). */
export function captionText(json: { events?: { segs?: { utf8?: string }[] }[] }): string {
	return (json.events ?? [])
		.map((e) => (e.segs ?? []).map((s) => s.utf8 ?? '').join(''))
		.join(' ')
		.replace(/\s+/g, ' ')
		.trim();
}

async function youtube(url: string, id: string | null): Promise<VideoInfo> {
	// The consent cookie skips the EU cookie wall.
	const watchPage = async () => {
		const page = await getText(id ? `https://www.youtube.com/watch?v=${id}` : url, { cookie: 'CONSENT=YES+cb; SOCS=CAI' });
		return page.ok ? youtubeFromHtml(page.text) : null;
	};
	const captions = async (captionUrl: string | null) => {
		if (!captionUrl) return undefined;
		const c = await getText(`${captionUrl}&fmt=json3`);
		return c.ok && c.text.trim() ? captionText(JSON.parse(c.text)) || undefined : undefined;
	};
	const key = env.YOUTUBE_API_KEY;
	if (key && id) {
		// The Data API, when there's a key: it isn't turned away like a server reading the page can be.
		const q = new URLSearchParams({ part: 'snippet', id, key });
		const res = await getText(`https://www.googleapis.com/youtube/v3/videos?${q}`);
		const s = res.ok ? JSON.parse(res.text).items?.[0]?.snippet : null;
		if (s?.title) {
			const t = s.thumbnails ?? {};
			// The API has no captions: they still come from the page, and only if AI needs them.
			return {
				title: s.title, description: s.description ?? '', thumbnail: (t.maxres ?? t.standard ?? t.high ?? t.medium ?? t.default)?.url ?? null,
				loadTranscript: async () => captions((await watchPage())?.captionUrl ?? null)
			};
		}
	}
	const info = await watchPage();
	if (!info) throw new Error('YouTube didn’t show the video’s details to the server. Set YOUTUBE_API_KEY, or paste the description into the Paste tab.');
	return {
		title: info.title, description: info.description, thumbnail: info.thumbnail ?? (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null),
		loadTranscript: () => captions(info.captionUrl)
	};
}

async function tiktok(url: string): Promise<VideoInfo> {
	// oEmbed gives the caption (as "title") and a thumbnail without a page that needs scripts.
	const res = await getText(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
	const o = res.ok ? (JSON.parse(res.text) as { title?: string; thumbnail_url?: string; author_name?: string }) : null;
	if (o?.title) return { title: firstLine(o.title) || `TikTok by ${o.author_name ?? 'unknown'}`, description: o.title, thumbnail: o.thumbnail_url ?? null };
	const page = await getText(url);
	const data = jsonAfter(page.text, 'id="__UNIVERSAL_DATA_FOR_REHYDRATION__"');
	const item = data?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
	const desc: string = item?.desc ?? meta(page.text, 'og:description') ?? '';
	if (!desc) throw new Error('TikTok didn’t show the video’s caption to the server. Paste the caption into the Paste tab instead.');
	return { title: firstLine(desc), description: desc, thumbnail: item?.video?.cover ?? meta(page.text, 'og:image') };
}

/** An Instagram post's caption, from the page's preview tags ("12 likes, 3 comments - cook on May 1, 2026: "caption""). */
export function instagramFromHtml(html: string): VideoInfo | null {
	const raw = meta(html, 'og:description') ?? meta(html, 'description');
	if (!raw) return null;
	const text = decodeEntities(raw);
	const caption = text.match(/^[\d.,\s]*[KkMm]?\s*likes?,\s*[\d.,\s]*[KkMm]?\s*comments?\s*-\s*[^:]+:\s*["“]?([\s\S]*?)["”]?\.?\s*$/)?.[1] ?? text;
	return { title: firstLine(caption), description: caption, thumbnail: meta(html, 'og:image') };
}

async function instagram(url: string): Promise<VideoInfo> {
	const page = await getText(url);
	const info = page.ok ? instagramFromHtml(page.text) : null;
	if (!info?.description) throw new Error('Instagram didn’t show the post to the server (it often asks to sign in). Paste the caption into the Paste tab instead.');
	return info;
}

const decodeEntities = (s: string) =>
	s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
		.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/* ---------- from a video's words to a recipe ---------- */

/** A tidy recipe name from a video title: no hashtags, emoji or "| Channel" tail. */
export function cleanTitle(title: string): string {
	const t = title
		.replace(/#[\p{L}\p{N}_]+/gu, '')
		.replace(/\p{Extended_Pictographic}|️/gu, '')
		.replace(/\s*\|.*$/, '')
		.replace(/\s+/g, ' ')
		.trim();
	return t || title.trim();
}

const firstLine = (s: string) => cleanTitle(s.split('\n').map((l) => l.trim()).find((l) => l && !/^#/.test(l)) ?? '').slice(0, 120);

/** Links in a description that may be the written recipe (not other social sites, shops or link pages). */
export function recipeLinks(text: string): string[] {
	const NOT = /(^|\.)(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|facebook\.com|fb\.com|twitter\.com|x\.com|threads\.net|pinterest\.\w+|amazon\.\w+|amzn\.\w+|patreon\.com|linktr\.ee|spotify\.com|apple\.com|discord\.gg|twitch\.tv|snapchat\.com|ko-fi\.com|buymeacoffee\.com|geni\.us)$/i;
	const out: string[] = [];
	for (const m of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
		const link = trimLink(m[0]);
		try {
			const u = new URL(link);
			if (NOT.test(u.hostname.replace(/^www\./, '')) || out.includes(u.href)) continue;
			out.push(u.href);
		} catch {
			/* not a link after all */
		}
	}
	return out;
}

/** The description read like pasted text, when it lists ingredients. Timestamps, links and hashtags are left out. */
export function draftFromDescription(info: Pick<VideoInfo, 'title' | 'description'>): RecipeDraft | null {
	const lines = info.description
		.split('\n')
		.map((l) => l.trim())
		.filter((l) => !/^\(?\d{1,2}:\d{2}(:\d{2})?\)?\b/.test(l) && !/https?:\/\//.test(l) && !/^(#[\p{L}\p{N}_]+\s*)+$/u.test(l));
	const draft = parseRecipeText([cleanTitle(info.title), ...lines].join('\n'));
	const real = draft.ingredients.filter((i) => i.food && (i.quantity != null || i.unit));
	// Headed "Ingredients" with steps, two lines will do; a caption without that structure needs three.
	const structured = lines.some((l) => isIngredientsHeading(l)) && draft.steps.length > 0;
	if (real.length < (structured ? 1 : 3)) return null;
	return draft;
}

export interface VideoDeps {
	scrape: typeof scrapeUrl;
	ai: ((text: string) => Promise<RecipeDraft>) | null;
}

/** Turn what a video says about itself into a recipe draft; see the top of this file for the order. */
export async function recipeFromVideo(url: string, info: VideoInfo, deps: VideoDeps): Promise<{ draft: RecipeDraft; imageUrl: string | null }> {
	const done = (draft: RecipeDraft, imageUrl = info.thumbnail) => ({
		draft: { ...draft, name: draft.name?.trim() || cleanTitle(info.title), sourceUrl: url },
		imageUrl
	});
	const fromText = draftFromDescription(info);
	if (fromText) return done({ ...fromText, name: cleanTitle(info.title) });
	for (const link of recipeLinks(info.description).slice(0, 3)) {
		try {
			const page = await deps.scrape(link, { publicOnly: true }); // whoever made the video wrote it, not the person importing
			if (page.draft.ingredients.length) {
				const extras = { ...(page.draft.extras ?? {}), 'Written recipe': link };
				return done({ ...page.draft, extras }, info.thumbnail ?? page.imageUrl);
			}
		} catch {
			/* try the next link */
		}
	}
	if (deps.ai) {
		const transcript = info.transcript ?? (await info.loadTranscript?.().catch(() => undefined));
		const words = [`Title: ${info.title}`, `Description:\n${info.description}`, transcript ? `What is said in the video:\n${transcript}` : ''].filter(Boolean).join('\n\n');
		const draft = await deps.ai(`This is a cooking video. Write down the recipe it shows.\n\n${words}`);
		if (!draft.ingredients?.some((i) => i.food || i.originalText) || !draft.steps?.some((st) => st.text?.trim()))
			throw new Error('The AI couldn’t find a recipe in this video’s words. Paste the recipe into the Paste tab instead.');
		return done({ ...draft, tags: [...(draft.tags ?? []), 'ai'] });
	}
	throw new Error('This video’s description doesn’t list the ingredients or link to a written recipe. With an AI provider (Settings → AI), Ladlewell can read the recipe from the video’s words.');
}

/** Import a recipe from a video link. */
export async function importVideo(url: string, ai = recipeFromText): Promise<{ draft: RecipeDraft; imageUrl: string | null }> {
	const src = videoSource(url);
	if (!src) throw new Error('Not a video link');
	const info = src.platform === 'youtube' ? await youtube(url, src.id) : src.platform === 'tiktok' ? await tiktok(url) : await instagram(url);
	return recipeFromVideo(url, info, { scrape: scrapeUrl, ai: aiEnabled() ? ai : null });
}

/** Import from any link: a video (read by `ai`, if it comes to that), or a recipe page. */
export const importFromUrl = (url: string, ai?: (text: string) => Promise<RecipeDraft>) => (videoSource(url) ? importVideo(url, ai) : scrapeUrl(url));
