import { error } from '@sveltejs/kit';
import { lineToIngredient } from '$lib/editor';
import { findTimer } from '$lib/parse';
import { recipeTooLong } from '$lib/limits';
import type { Ingredient, RecipeDraft, Step } from '$lib/types';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A list of text lines or objects. Anything else is turned down: saving it would lose what the recipe had. */
function entries(v: unknown, name: string): (string | Record<string, unknown>)[] {
	if (v == null) return [];
	if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' || isObject(x))) throw error(400, `Send ${name} as a list of text lines or objects`);
	return v;
}

/**
 * A recipe as the API takes it: ingredients and steps may be plain text lines, and a step that says nothing about a
 * timer (null means none) gets the one its text mentions. Only the fields that were sent are in the result.
 */
export function readRecipeBody(body: unknown): Partial<RecipeDraft> {
	if (!isObject(body)) throw error(400, 'Send JSON');
	const out: Partial<RecipeDraft> = { ...body };
	if ('ingredients' in body) out.ingredients = entries(body.ingredients, 'ingredients').map((i) => (typeof i === 'string' ? lineToIngredient(i) : (i as Ingredient)));
	if ('steps' in body) {
		out.steps = entries(body.steps, 'steps').map((s) => {
			const step = typeof s === 'string' ? { text: s } : (s as unknown as Step);
			return { ...step, timerSeconds: step.timerSeconds === undefined ? findTimer(String(step.text ?? '')) : step.timerSeconds };
		});
	}
	if (recipeTooLong(out)) throw error(413, 'That’s too long to be one recipe');
	return out;
}
