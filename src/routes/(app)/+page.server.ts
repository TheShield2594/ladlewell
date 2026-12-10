import { all } from '$lib/server/db';
import { householdPeople, resolveFavorites } from '$lib/server/people';
import { fail } from '@sveltejs/kit';
import { applySwitches, bulkTerms, canEdit, deleteRecipe, getRecipe, listRecipeFoods, listRecipes, listTerms, queryFromParams, setUserRecipe } from '$lib/server/recipes';
import { removeImage } from '$lib/server/images';
import { addRecipeToList, ensureList } from '$lib/server/shopping';
import { isoDate } from '$lib/format';
import { translate, type Params } from '$lib/i18n/core';
import { RECIPE_SWITCHES, type RecipeSwitch } from '$lib/types';

export const load = ({ locals, url }) => {
	const p = url.searchParams;
	const today = new Date();
	const end = new Date(today);
	end.setDate(end.getDate() + 6);
	const plan = all<Record<string, any>>(
		`SELECT m.id, m.date, m.meal, m.title, m.note, r.slug, r.name, r.image, coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes) AS minutes
		 FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id WHERE m.household_id = ? AND m.date BETWEEN ? AND ?
		 ORDER BY m.date, CASE m.meal WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'dinner' THEN 2 ELSE 3 END`,
		locals.user!.householdId, isoDate(today), isoDate(end)
	);
	const { person, ...filters } = resolveFavorites(queryFromParams(p), locals.user!);
	const filtered = !!(filters.q || filters.favorites || filters.tags.length || filters.categories.length || filters.tools.length || filters.foods.length);
	return {
		today: isoDate(today),
		plan,
		categories: listTerms('category'),
		tags: listTerms('tag'),
		tools: listTerms('tool'),
		foods: listRecipeFoods(),
		recent: filtered ? [] : listRecipes(locals.user!.id, { sort: 'recent', limit: 8 }).items,
		results: listRecipes(locals.user!.id, { ...filters, limit: 48 }),
		filters: { ...filters, favoritesOf: person?.username ?? '' },
		person,
		people: householdPeople(locals.user!),
		filtered
	};
};

export const actions = {
	bulk: async ({ request, locals }) => {
		const t = (key: string, params?: Params) => translate(locals.locale, key, params);
		const f = await request.formData();
		const ids = String(f.get('ids') ?? '').split(',').filter(Boolean).slice(0, 1000);
		const op = String(f.get('op'));
		if (!ids.length) return fail(400, { bulkError: t('Select some recipes first.') });
		const name = String(f.get('name') ?? '').trim();
		if (op === 'tag' || op === 'category' || op === 'tool' || op === 'untag') {
			if (!name) return fail(400, { bulkError: t('Type a name.') });
			bulkTerms(ids, op === 'untag' ? 'tag' : op, name, op === 'untag');
			return { bulkDone: ids.length === 1 ? t('Updated {n} recipe.', { n: ids.length }) : t('Updated {n} recipes.', { n: ids.length }) };
		}
		if (op === 'favorite') {
			for (const id of ids) setUserRecipe(locals.user!.id, id, { favorite: true });
			return { bulkDone: t('Added {n} to favorites.', { n: ids.length }) };
		}
		if (op === 'list') {
			const list = ensureList(locals.user!.householdId);
			let n = 0;
			for (const id of ids) n += addRecipeToList(list, id, 1, { skipPantry: true });
			return { bulkDone: t('Added {n} items to your shopping list.', { n }) };
		}
		if (op === 'settings') {
			const key = String(f.get('setting')) as RecipeSwitch;
			if (!RECIPE_SWITCHES.includes(key)) return fail(400, { bulkError: t('Choose a setting.') });
			let n = 0;
			for (const id of ids) {
				const r = getRecipe(id);
				if (!r || !canEdit(r, locals.user!)) continue;
				applySwitches(r.id, { [key]: f.get('value') === 'on' });
				n++;
			}
			const locked = ids.length - n;
			if (locked) return { bulkDone: t('Changed {n} of {total} (the rest are locked).', { n, total: ids.length }) };
			return { bulkDone: ids.length === 1 ? t('Updated {n} recipe.', { n }) : t('Updated {n} recipes.', { n }) };
		}
		if (op === 'delete') {
			let n = 0;
			for (const id of ids) {
				const r = getRecipe(id);
				if (!r || !canEdit(r, locals.user!)) continue;
				removeImage(deleteRecipe(id));
				n++;
			}
			const locked = ids.length - n;
			if (locked) return { bulkDone: n === 1 ? t('Deleted {n} recipe ({locked} locked).', { n, locked }) : t('Deleted {n} recipes ({locked} locked).', { n, locked }) };
			return { bulkDone: n === 1 ? t('Deleted {n} recipe.', { n }) : t('Deleted {n} recipes.', { n }) };
		}
		return fail(400);
	}
};
