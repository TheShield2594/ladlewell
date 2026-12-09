import { error, fail, redirect } from '@sveltejs/kit';
import { canEdit, getRecipe, saveRecipe } from '$lib/server/recipes';
import { aiEnabled, parseIngredientsAi } from '$lib/server/ai';
import { emit } from '$lib/server/webhooks';
import type { Ingredient } from '$lib/types';
import { translate } from '$lib/i18n/core';

function editable(slug: string, user: App.Locals['user'], locale: App.Locals['locale']) {
	const r = getRecipe(slug, user!.id);
	if (!r) throw error(404, translate(locale, 'Recipe not found'));
	if (!canEdit(r, user!)) throw error(403, translate(locale, 'This recipe is locked by its owner.'));
	return r;
}

export const load = ({ params, locals }) => ({ recipe: editable(params.slug, locals.user, locals.locale), ai: aiEnabled() });

export const actions = {
	save: async ({ request, params, locals }) => {
		const r = editable(params.slug, locals.user, locals.locale);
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
			originalText: i.originalText ?? r.ingredients[n]?.originalText ?? null
		}));
		const steps = r.steps.map((s, n) => {
			const l = body.links[n];
			return { ...s, ingredients: Array.isArray(l) ? l.filter((k) => Number.isInteger(k) && k >= 0 && k < ingredients.length) : null };
		});
		const { slug } = saveRecipe({ ...r, ingredients, steps }, { id: r.id });
		emit('recipe.updated', { slug, name: r.name });
		throw redirect(303, `/r/${slug}`);
	},
	ai: async ({ request, params, locals }) => {
		editable(params.slug, locals.user, locals.locale);
		const lines = JSON.parse(String((await request.formData()).get('lines') ?? '[]')) as string[];
		if (!Array.isArray(lines) || !lines.length) return fail(400, { error: translate(locals.locale, 'Nothing to parse.') });
		try {
			return { parsed: await parseIngredientsAi(lines.slice(0, 200).map(String)) };
		} catch (e) {
			return fail(400, { error: (e as Error).message });
		}
	}
};
