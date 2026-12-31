import { fail, redirect } from '@sveltejs/kit';
import { readShare, saveRecipe } from '$lib/server/recipes';
import { recipeFor } from '$lib/server/recipe-access';
import { aiEnabled, forPerson, parseIngredientsAi } from '$lib/server/ai';
import { recipeLines } from '$lib/server/sub-recipes';
import { emitRecipe } from '$lib/server/webhooks';
import type { Ingredient } from '$lib/types';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals }) => {
	const recipe = recipeFor(locals, params.slug, { edit: true });
	return {
		recipe, ai: aiEnabled(),
		// How much of another recipe each line takes when no one says, by line.
		shares: recipeLines(recipe.id, locals.user!.householdId).map((l) => (l.sub ? l.automatic : null))
	};
};

export const actions = {
	save: async ({ request, params, locals }) => {
		const r = recipeFor(locals, params.slug, { edit: true });
		let body: { ingredients: Ingredient[]; links: (number[] | null)[] };
		try {
			body = JSON.parse(String((await request.formData()).get('payload')));
		} catch {
			return fail(400, { error: translate(locals.locale, 'Something went wrong reading the form. Try again.') });
		}
		if (!Array.isArray(body.ingredients) || !Array.isArray(body.links)) return fail(400, { error: translate(locals.locale, 'Something went wrong reading the form.') });
		const ingredients = body.ingredients.map((i, n) => ({
			...r.ingredients[n],
			section: i.section ?? null,
			quantity: Number(i.quantity) > 0 ? Number(i.quantity) : null,
			unit: i.unit?.trim() || null,
			food: i.food?.trim() || null,
			note: i.note?.trim() || null,
			substitutes: Array.isArray(i.substitutes) ? i.substitutes.map(String) : (r.ingredients[n]?.substitutes ?? null),
			refShare: readShare(i.refShare),
			originalText: i.originalText ?? r.ingredients[n]?.originalText ?? null
		}));
		const steps = r.steps.map((s, n) => {
			const l = body.links[n];
			return { ...s, ingredients: Array.isArray(l) ? l.filter((k) => Number.isInteger(k) && k >= 0 && k < ingredients.length) : null };
		});
		const { slug } = saveRecipe({ ...r, ingredients, steps }, { id: r.id, userId: locals.user!.id });
		emitRecipe('recipe.updated', r.householdId, { slug, name: r.name });
		throw redirect(303, `/r/${slug}`);
	},
	ai: async ({ request, params, locals }) => {
		recipeFor(locals, params.slug, { edit: true });
		const lines = JSON.parse(String((await request.formData()).get('lines') ?? '[]')) as string[];
		if (!Array.isArray(lines) || !lines.length) return fail(400, { error: translate(locals.locale, 'Nothing to parse.') });
		try {
			return { parsed: await forPerson(locals.user!.id, locals.locale, () => parseIngredientsAi(lines.slice(0, 200).map(String))) };
		} catch (e) {
			return fail(400, { error: (e as Error).message });
		}
	}
};
