import { ingredientText } from '$lib/format';
import type { Recipe } from '$lib/types';
import { chat, prompt } from './ai';

type Turn = { role: 'user' | 'assistant'; content: string };
/** Enough to follow a conversation at the stove without sending an afternoon of it each time. */
const MAX_TURNS = 8;
const MAX_CHARS = 2000;

/** The conversation so far, as the page sends it back: only well-formed turns, the latest few. */
export function readHistory(list: unknown): Turn[] {
	if (!Array.isArray(list)) return [];
	return list
		.filter((t): t is Turn => (t?.role === 'user' || t?.role === 'assistant') && typeof t.content === 'string' && !!t.content.trim())
		.slice(-MAX_TURNS)
		.map(({ role, content }) => ({ role, content: content.slice(0, MAX_CHARS) }));
}

/** The recipe as the assistant reads it, at the amounts on screen. */
export function recipeBrief(r: Pick<Recipe, 'name' | 'servings' | 'cookTemp' | 'ingredients' | 'steps' | 'notes'>, scale = 1): string {
	return [
		`Recipe: ${r.name}`,
		r.servings ? `Serves: ${Math.round(r.servings * scale * 100) / 100}` : '',
		r.cookTemp ? `Temperature: ${r.cookTemp}` : '',
		'Ingredients:', ...r.ingredients.map((i) => `- ${ingredientText(i, scale)}`),
		'Method:', ...r.steps.map((s, n) => `${n + 1}. ${s.text}`),
		...(r.notes.length ? ['Notes:', ...r.notes.map((n) => [n.title, n.text].filter(Boolean).join(': '))] : [])
	].filter(Boolean).join('\n').slice(0, 20000);
}

export async function askAboutRecipe(r: Recipe, question: string, o: { history?: unknown; scale?: number; step?: number; locale?: string | null } = {}): Promise<string> {
	const system = `${prompt('recipe-assistant')}\nAnswer in the language of the question${o.locale ? ` (the app is set to "${o.locale}")` : ''}.\n\n${recipeBrief(r, o.scale)}`;
	const at = o.step && r.steps[o.step - 1] ? `\n\nThey are cooking it now and are at step ${o.step}.` : '';
	const answer = (await chat('ask', [{ role: 'system', content: system + at }, ...readHistory(o.history), { role: 'user', content: question.slice(0, MAX_CHARS) }])).trim();
	if (!answer) throw new Error('The AI didn’t answer. Try asking again.');
	return answer;
}
