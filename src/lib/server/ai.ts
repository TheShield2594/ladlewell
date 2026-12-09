import type { RecipeDraft } from '$lib/types';
import { getSetting } from './settings';
import { parseIngredient, findTimer, parseDuration } from '$lib/parse';

/** Any OpenAI-compatible chat completions API: OpenAI, Ollama, OpenRouter, LM Studio, LocalAI, Groq… */
export interface AiConfig {
	baseUrl: string;
	apiKey: string;
	model: string;
	visionModel: string;
}

export const aiConfig = (): AiConfig => ({
	baseUrl: process.env.AI_BASE_URL ?? getSetting('ai.baseUrl', ''),
	apiKey: process.env.AI_API_KEY ?? getSetting('ai.apiKey', ''),
	model: process.env.AI_MODEL ?? getSetting('ai.model', ''),
	visionModel: process.env.AI_VISION_MODEL ?? getSetting('ai.visionModel', '')
});

export const aiEnabled = () => {
	const c = aiConfig();
	return !!(c.baseUrl && c.model);
};

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export async function chat(messages: { role: 'system' | 'user'; content: string | Part[] }[], opts: { vision?: boolean; json?: boolean } = {}) {
	const c = aiConfig();
	if (!c.baseUrl || !c.model) throw new Error('AI isn’t set up. An admin can add a provider in Settings → AI.');
	const res = await fetch(c.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
		method: 'POST',
		headers: { 'content-type': 'application/json', ...(c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {}) },
		body: JSON.stringify({
			model: (opts.vision && c.visionModel) || c.model,
			messages,
			temperature: 0.2,
			...(opts.json ? { response_format: { type: 'json_object' } } : {})
		}),
		signal: AbortSignal.timeout(120_000)
	});
	if (!res.ok) throw new Error(`The AI provider said ${res.status}: ${(await res.text()).slice(0, 200)}`);
	const data = await res.json();
	return String(data.choices?.[0]?.message?.content ?? '');
}

const SCHEMA = `Reply with one JSON object only, no prose:
{"name": string, "description": string, "servings": number|null, "yield": string|null, "prepTime": string|null, "cookTime": string|null, "totalTime": string|null,
 "ingredients": [{"section": string|null, "text": string}], "steps": [{"section": string|null, "text": string}],
 "notes": [{"title": string, "text": string}], "tags": string[], "categories": string[], "tools": string[]}
Times like "PT1H30M" or "1 hour 30 minutes". Keep each ingredient as written on one line (amount, unit, food, note). Use the recipe's own language.`;

function extractJson(text: string): any {
	const t = text.replace(/^```(?:json)?\s*|\s*```$/g, '');
	const start = t.indexOf('{');
	const end = t.lastIndexOf('}');
	if (start < 0 || end < start) throw new Error('The AI didn’t return a recipe.');
	return JSON.parse(t.slice(start, end + 1));
}

export function toDraft(j: any): RecipeDraft {
	const list = (v: unknown) => (Array.isArray(v) ? v : []);
	const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
	return {
		name: s(j.name) || 'Untitled recipe',
		description: s(j.description),
		servings: Number(j.servings) || null,
		yieldText: s(j.yield) || null,
		prepMinutes: parseDuration(s(j.prepTime)),
		cookMinutes: parseDuration(s(j.cookTime)),
		totalMinutes: parseDuration(s(j.totalTime)),
		ingredients: list(j.ingredients)
			.map((i: any) => (typeof i === 'string' ? { text: i, section: null } : i))
			.filter((i: any) => s(i.text))
			.map((i: any) => ({ ...parseIngredient(s(i.text)), section: s(i.section) || null })),
		steps: list(j.steps)
			.map((st: any) => (typeof st === 'string' ? { text: st, section: null } : st))
			.filter((st: any) => s(st.text))
			.map((st: any) => ({ text: s(st.text), section: s(st.section) || null, timerSeconds: findTimer(s(st.text)) })),
		notes: list(j.notes).filter((n: any) => s(n?.text)).map((n: any) => ({ title: s(n.title), text: s(n.text) })),
		tags: list(j.tags).map(s).filter(Boolean),
		categories: list(j.categories).map(s).filter(Boolean),
		tools: list(j.tools).map(s).filter(Boolean)
	};
}

/** Read a recipe from photos of a cookbook page, a handwritten card or a screenshot. */
export async function recipeFromImages(images: { bytes: Uint8Array; mime: string }[]): Promise<RecipeDraft> {
	const parts: Part[] = [
		{ type: 'text', text: `Transcribe the recipe in these image(s). If it spans several pages, combine them. Don't invent anything that isn't shown.\n${SCHEMA}` },
		...images.map((i) => ({ type: 'image_url' as const, image_url: { url: `data:${i.mime};base64,${Buffer.from(i.bytes).toString('base64')}` } }))
	];
	return toDraft(extractJson(await chat([{ role: 'user', content: parts }], { vision: true })));
}

/** "Create with AI": write a recipe from a request like "a quick weeknight dal with spinach". */
export async function recipeFromPrompt(prompt: string): Promise<RecipeDraft> {
	const out = await chat(
		[
			{ role: 'system', content: 'You are a careful recipe developer. Write practical, tested-style home recipes with exact amounts.' },
			{ role: 'user', content: `${prompt.trim()}\n\n${SCHEMA}` }
		],
		{ json: true }
	);
	return toDraft(extractJson(out));
}

/** Clean up messy text (or HTML stripped to text) into a recipe when the rule-based parser isn't enough. */
export async function recipeFromText(text: string): Promise<RecipeDraft> {
	return toDraft(extractJson(await chat([{ role: 'user', content: `Turn this into a structured recipe.\n${SCHEMA}\n\n---\n${text.slice(0, 30000)}` }], { json: true })));
}

/** Split ingredient lines into amount, unit, food and note: Mealie's "parse with AI" (OpenAI parser). */
export async function parseIngredientsAi(lines: string[]): Promise<{ quantity: number | null; unit: string | null; food: string | null; note: string | null }[]> {
	const out = await chat(
		[
			{
				role: 'system',
				content:
					'You split recipe ingredient lines into parts. Reply with JSON only: {"ingredients":[{"quantity":number|null,"unit":string|null,"food":string|null,"note":string|null}]}, one entry per input line, same order. ' +
					'quantity is a decimal number (1/2 → 0.5, "1 1/2" → 1.5, ranges → the lower number). unit is the measuring unit as written (cup, tbsp, g, clove, can…) or null. ' +
					'food is the ingredient itself, without size or preparation words. note holds everything else (chopped, to taste, at room temperature, brand, alternatives). Keep the original language.'
			},
			{ role: 'user', content: lines.map((l, i) => `${i + 1}. ${l}`).join('\n') }
		],
		{ json: true }
	);
	const j = extractJson(out);
	const list: any[] = Array.isArray(j) ? j : (j.ingredients ?? []);
	return lines.map((_, i) => {
		const x = list[i] ?? {};
		const q = Number(x.quantity);
		const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
		return { quantity: Number.isFinite(q) && q > 0 ? q : null, unit: s(x.unit), food: s(x.food), note: s(x.note) };
	});
}
