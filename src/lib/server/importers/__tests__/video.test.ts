import { describe, expect, it, vi } from 'vitest';
import {
	captionText, cleanTitle, draftFromDescription, instagramFromHtml, jsonAfter, recipeFromVideo, recipeLinks, videoSource, youtubeFromHtml
} from '../video';

describe('videoSource', () => {
	it('knows YouTube, TikTok and Instagram links', () => {
		expect(videoSource('https://www.youtube.com/watch?v=abc123XYZ_-&t=30')).toEqual({ platform: 'youtube', id: 'abc123XYZ_-' });
		expect(videoSource('https://youtu.be/abc123?si=x')).toEqual({ platform: 'youtube', id: 'abc123' });
		expect(videoSource('https://m.youtube.com/shorts/Short1')).toEqual({ platform: 'youtube', id: 'Short1' });
		expect(videoSource('https://www.tiktok.com/@cook/video/7312345678901234567')).toEqual({ platform: 'tiktok', id: '7312345678901234567' });
		expect(videoSource('https://vm.tiktok.com/ZMabcdef/')).toEqual({ platform: 'tiktok', id: null });
		expect(videoSource('https://www.instagram.com/reel/C1a2b3c4/')).toEqual({ platform: 'instagram', id: 'C1a2b3c4' });
		expect(videoSource('https://www.instagram.com/p/C9xyz/?img_index=1')).toEqual({ platform: 'instagram', id: 'C9xyz' });
	});
	it('leaves everything else to the recipe-page reader', () => {
		for (const u of ['https://www.youtube.com/@channel', 'https://www.tiktok.com/@cook', 'https://www.instagram.com/cook/', 'https://example.com/watch?v=1', 'not a url'])
			expect(videoSource(u)).toBeNull();
	});
});

const DESCRIPTION = `The creamiest one-pot pasta, ready in 20 minutes!

0:00 Intro
1:12 Making the sauce

INGREDIENTS
200g spaghetti
2 cloves garlic
1 tbsp olive oil
150ml cream
50g parmesan

METHOD
1. Boil the pasta in salted water until al dente, about 10 minutes.
2. Fry the garlic in the oil, add the cream and the cheese, then toss with the pasta.

Full recipe: https://myblog.example/one-pot-pasta
Follow me https://instagram.com/cook
#pasta #dinner`;

describe('reading a description', () => {
	it('reads the recipe and leaves out timestamps, links and hashtags', () => {
		const d = draftFromDescription({ title: 'One-Pot Pasta 🍝 #shorts | Cook TV', description: DESCRIPTION })!;
		expect(d.name).toBe('One-Pot Pasta');
		expect(d.ingredients.map((i) => i.food)).toEqual(['spaghetti', 'garlic', 'olive oil', 'cream', 'parmesan']);
		expect(d.steps).toHaveLength(2);
		expect(JSON.stringify(d)).not.toMatch(/Intro|instagram|#pasta/);
	});
	it('gives up on a description without ingredients', () => {
		expect(draftFromDescription({ title: 'Vlog', description: 'Today we cooked 3 things!\n0:00 Intro\n#vlog' })).toBeNull();
	});
	it('finds links that may be the written recipe', () => {
		expect(recipeLinks(DESCRIPTION)).toEqual(['https://myblog.example/one-pot-pasta']);
		expect(recipeLinks('Shop: https://amzn.to/x and https://www.youtube.com/@me, recipe at https://food.example/r/1.')).toEqual(['https://food.example/r/1']);
	});
	it('cleans titles', () => {
		expect(cleanTitle('Best Banana Bread EVER 🍌🍞 | Joe’s Kitchen')).toBe('Best Banana Bread EVER');
		expect(cleanTitle('#shorts #recipe')).toBe('#shorts #recipe');
	});
});

describe('reading the platforms', () => {
	it('reads a YouTube watch page', () => {
		const player = {
			videoDetails: { title: 'Soup "with" braces {}', shortDescription: 'Line 1\nLine 2', thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com/s.jpg', width: 120 }, { url: 'https://i.ytimg.com/l.jpg', width: 1280 }] } },
			captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://yt/asr', languageCode: 'en', kind: 'asr' }, { baseUrl: 'https://yt/de', languageCode: 'de' }, { baseUrl: 'https://yt/en', languageCode: 'en' }] } }
		};
		const html = `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};var meta = {};</script>`;
		expect(youtubeFromHtml(html)).toEqual({ title: 'Soup "with" braces {}', description: 'Line 1\nLine 2', thumbnail: 'https://i.ytimg.com/l.jpg', captionUrl: 'https://yt/en' });
		expect(youtubeFromHtml('<html>consent wall</html>')).toBeNull();
		expect(jsonAfter('x = {"a": {"b": "}"}} trailing', 'x =')).toEqual({ a: { b: '}' } });
	});
	it('reads captions', () => {
		expect(captionText({ events: [{ segs: [{ utf8: 'Add the ' }, { utf8: 'flour' }] }, {}, { segs: [{ utf8: '\nand stir.' }] }] })).toBe('Add the flour and stir.');
	});
	it('reads an Instagram post’s caption from its preview tags', () => {
		const html = `<meta property="og:description" content="1,234 likes, 56 comments - cook on May 1, 2026: &quot;Lemon cake 🍋&#10;Ingredients:&#10;200g flour&quot;." /><meta property="og:image" content="https://cdn.example/p.jpg" />`;
		expect(instagramFromHtml(html)).toEqual({ title: 'Lemon cake', description: 'Lemon cake 🍋\nIngredients:\n200g flour', thumbnail: 'https://cdn.example/p.jpg' });
	});
});

describe('recipeFromVideo', () => {
	const url = 'https://youtu.be/abc';
	it('takes the description first', async () => {
		const scrape = vi.fn();
		const r = await recipeFromVideo(url, { title: 'One-Pot Pasta', description: DESCRIPTION, thumbnail: 'https://i/t.jpg' }, { scrape, ai: null });
		expect(r.draft).toMatchObject({ name: 'One-Pot Pasta', sourceUrl: url });
		expect(r.imageUrl).toBe('https://i/t.jpg');
		expect(scrape).not.toHaveBeenCalled();
	});
	it('then a recipe page the description links to', async () => {
		const scrape = vi.fn(async (u: string) => {
			if (u.includes('broken')) throw new Error('404');
			return { draft: { name: 'Blog Pasta', ingredients: [{ food: 'pasta' }], steps: [] }, imageUrl: 'https://blog/img.jpg' };
		});
		const r = await recipeFromVideo(url, { title: 'Pasta', description: 'Recipe: https://broken.example/x\nhttps://blog.example/pasta', thumbnail: null }, { scrape, ai: null });
		expect(scrape).toHaveBeenCalledTimes(2);
		expect(r.draft).toMatchObject({ name: 'Blog Pasta', sourceUrl: url, extras: { 'Written recipe': 'https://blog.example/pasta' } });
		expect(r.imageUrl).toBe('https://blog/img.jpg');
	});
	it('then AI, with the captions, and otherwise says what would help', async () => {
		const ai = vi.fn(async () => ({ name: '', ingredients: [{ food: 'eggs' }], steps: [{ text: 'Fry them.' }] }));
		const info = { title: 'Eggs 3 ways', description: 'So easy', thumbnail: null, transcript: 'crack two eggs' };
		const r = await recipeFromVideo(url, info, { scrape: vi.fn(), ai });
		expect((ai.mock.calls[0] as unknown as string[])[0]).toContain('crack two eggs');
		expect(r.draft).toMatchObject({ name: 'Eggs 3 ways', tags: ['ai'] });
		await expect(recipeFromVideo(url, info, { scrape: vi.fn(), ai: null })).rejects.toThrow(/AI provider/);
	});
});

describe('review follow-ups', () => {
	const url = 'https://youtu.be/abc';
	it('takes a short recipe with ingredient and method headings', () => {
		const d = draftFromDescription({ title: 'Pancakes', description: 'Ingredients\n2 bananas\n4 eggs\n\nMethod\n1. Mash, mix and fry in small rounds.' });
		expect(d?.ingredients.map((i) => i.food)).toEqual(['bananas', 'eggs']);
	});
	it('keeps the video thumbnail over the linked page’s photo, and reads links with brackets', async () => {
		const scrape = vi.fn(async () => ({ draft: { name: 'B', ingredients: [{ food: 'x' }], steps: [] }, imageUrl: 'https://blog/img.jpg' }));
		const r = await recipeFromVideo(url, { title: 'T', description: 'Recipe (https://blog.example/r_(1))', thumbnail: 'https://i/t.jpg' }, { scrape, ai: null });
		expect(r.imageUrl).toBe('https://i/t.jpg');
		expect(scrape).toHaveBeenCalledWith('https://blog.example/r_(1)', { publicOnly: true });
	});
	it('reads captions only when AI needs them, and refuses an empty AI answer', async () => {
		const loadTranscript = vi.fn(async () => 'whisk three eggs');
		const ai = vi.fn(async () => ({ name: 'Nothing', ingredients: [], steps: [] }));
		await expect(recipeFromVideo(url, { title: 'T', description: '', thumbnail: null, loadTranscript }, { scrape: vi.fn(), ai })).rejects.toThrow(/couldn’t find a recipe/);
		expect((ai.mock.calls[0] as unknown as string[])[0]).toContain('whisk three eggs');
		await recipeFromVideo(url, { title: 'P', description: DESCRIPTION, thumbnail: null, loadTranscript: vi.fn() }, { scrape: vi.fn(), ai });
	});
});
