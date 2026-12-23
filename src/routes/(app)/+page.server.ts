import { planEntries } from '$lib/server/mealplan';
import { householdPeople, resolveFavorites } from '$lib/server/people';
import { fail } from '@sveltejs/kit';
import { applySwitches, bulkTerms, canEdit, getRecipe, listRecipeFoods, listRecipes, listTerms, queryFromParams, recipeVisible, setUserRecipe, trashRecipe } from '$lib/server/recipes';
import { libraryVisible } from '$lib/server/households';
import { addRecipeToList, ensureList } from '$lib/server/shopping';
import { isoDate } from '$lib/format';
import { translate, type Params } from '$lib/i18n/core';
import { RECIPE_SWITCHES, type RecipeSwitch } from '$lib/types';

export const load = ({ locals, url }) => {
	const p = url.searchParams;
	const today = new Date();
	const end = new Date(today);
	end.setDate(end.getDate() + 6);
	const plan = planEntries(locals.user!.householdId, isoDate(today), isoDate(end));
	const { person, ...filters } = resolveFavorites(queryFromParams(p), locals.user!);
	// Just deleted from its page: the library offers to undo it.
	const gone = p.get('trashed') ? getRecipe(p.get('trashed')!, null, { trashed: true }) : null;
	const filtered = !!(filters.q || filters.favorites || filters.tags.length || filters.categories.length || filters.tools.length || filters.foods.length || filters.diet || filters.without.length || Object.keys(filters.nutrition).length);
	return {
		today: isoDate(today),
		plan,
		categories: listTerms('category', { visibleTo: locals.user!.householdId }),
		tags: listTerms('tag', { visibleTo: locals.user!.householdId }),
		tools: listTerms('tool', { visibleTo: locals.user!.householdId }),
		foods: listRecipeFoods(locals.user!.householdId),
		recent: filtered ? [] : listRecipes(locals.user!.id, { sort: 'recent', limit: 8 }).items,
		results: listRecipes(locals.user!.id, { ...filters, fuzzy: true, limit: 48 }),
		filters: { ...filters, favoritesOf: person?.username ?? '' },
		person,
		people: householdPeople(locals.user!),
		filtered,
		trashed: gone && !recipeVisible(gone.id, locals.user!.householdId) && libraryVisible(gone.householdId, locals.user!.householdId)
			? { id: gone.id, slug: gone.slug, name: gone.name }
			: null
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
			for (const id of ids) if (recipeVisible(id, locals.user!.householdId)) n += addRecipeToList(list, id, 1, { skipPantry: true });
			return { bulkDone: t('Added {n} items to your shopping list.', { n }) };
		}
		if (op === 'settings') {
			const key = String(f.get('setting')) as RecipeSwitch;
			if (!RECIPE_SWITCHES.includes(key)) return fail(400, { bulkError: t('Choose a setting.') });
			let n = 0;
			for (const id of ids) {
				const r = getRecipe(id);
				if (!r || !libraryVisible(r.householdId, locals.user!.householdId) || !canEdit(r, locals.user!)) continue;
				applySwitches(r.id, { [key]: f.get('value') === 'on' });
				n++;
			}
			const locked = ids.length - n;
			if (locked) return { bulkDone: t('Changed {n} of {total} (the rest are locked).', { n, total: ids.length }) };
			return { bulkDone: ids.length === 1 ? t('Updated {n} recipe.', { n }) : t('Updated {n} recipes.', { n }) };
		}
		if (op === 'delete') {
			const trashed: string[] = [];
			for (const id of ids) {
				const r = getRecipe(id);
				if (!r || !libraryVisible(r.householdId, locals.user!.householdId) || !canEdit(r, locals.user!)) continue;
				if (trashRecipe(r.id, locals.user!.id)) trashed.push(r.id);
			}
			const n = trashed.length;
			const locked = ids.length - n;
			const said = n === 1 ? t('Moved {n} recipe to the trash.', { n }) : t('Moved {n} recipes to the trash.', { n });
			return { bulkDone: locked ? `${said} ${t('{n} locked.', { n: locked })}` : said, trashed };
		}
		return fail(400);
	}
};
