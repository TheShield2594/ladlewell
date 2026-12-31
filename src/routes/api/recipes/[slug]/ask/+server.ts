import { error, json } from '@sveltejs/kit';
import { aiEnabled, AskedTooMuch, forPerson } from '$lib/server/ai';
import { askAboutRecipe } from '$lib/server/recipe-assistant';
import { recipeFor } from '$lib/server/recipe-access';
import { cleanScale } from '$lib/scaling';

/** Ask the AI about a recipe: {"question"}, with the conversation so far in "history", the "scale" and the "step" being cooked. */
export const POST = async ({ params, locals, request }) => {
	const recipe = recipeFor(locals, params.slug);
	if (!aiEnabled()) throw error(501, 'No AI provider is set up');
	const b = await request.json().catch(() => null);
	const question = typeof b?.question === 'string' ? b.question.trim() : '';
	if (!question) throw error(400, 'Send a question');
	try {
		return json({ answer: await forPerson(locals.user!.id, locals.locale, () => askAboutRecipe(recipe, question, { history: b.history, scale: cleanScale(b.scale), step: Number(b.step), locale: locals.locale })) });
	} catch (e) {
		throw error(e instanceof AskedTooMuch ? 429 : 502, (e as Error).message);
	}
};
