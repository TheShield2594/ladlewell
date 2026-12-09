import { all } from '$lib/server/db';
import { fail } from '@sveltejs/kit';
import { bulkTerms, canEdit, deleteRecipe, getRecipe, listRecipes, listTerms, setUserRecipe } from '$lib/server/recipes';
import { removeImage } from '$lib/server/images';
import { addRecipeToList, ensureList } from '$lib/server/shopping';
import { isoDate } from '$lib/format';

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
	const filters = {
		q: p.get('q') ?? '',
		tag: p.get('tag') ?? '',
		category: p.get('category') ?? '',
		favorites: p.get('favorites') === '1',
		sort: (p.get('sort') ?? 'recent') as 'recent' | 'name' | 'rating' | 'quick' | 'random'
	};
	const filtered = !!(filters.q || filters.tag || filters.category || filters.favorites);
	return {
		today: isoDate(today),
		plan,
		categories: listTerms('category'),
		tags: listTerms('tag'),
		recent: filtered ? [] : listRecipes(locals.user!.id, { sort: 'recent', limit: 8 }).items,
		results: listRecipes(locals.user!.id, { ...filters, limit: 48 }),
		filters,
		filtered
	};
};

export const actions = {
	bulk: async ({ request, locals }) => {
		const f = await request.formData();
		const ids = String(f.get('ids') ?? '').split(',').filter(Boolean).slice(0, 1000);
		const op = String(f.get('op'));
		if (!ids.length) return fail(400, { bulkError: 'Select some recipes first.' });
		const name = String(f.get('name') ?? '').trim();
		if (op === 'tag' || op === 'category' || op === 'tool' || op === 'untag') {
			if (!name) return fail(400, { bulkError: 'Type a name.' });
			bulkTerms(ids, op === 'untag' ? 'tag' : op, name, op === 'untag');
			return { bulkDone: `Updated ${ids.length} recipe${ids.length === 1 ? '' : 's'}.` };
		}
		if (op === 'favorite') {
			for (const id of ids) setUserRecipe(locals.user!.id, id, { favorite: true });
			return { bulkDone: `Added ${ids.length} to favorites.` };
		}
		if (op === 'list') {
			const list = ensureList(locals.user!.householdId);
			let n = 0;
			for (const id of ids) n += addRecipeToList(list, id, 1, { skipPantry: true });
			return { bulkDone: `Added ${n} items to your shopping list.` };
		}
		if (op === 'delete') {
			let n = 0;
			for (const id of ids) {
				const r = getRecipe(id);
				if (!r || !canEdit(r, locals.user!)) continue;
				removeImage(deleteRecipe(id));
				n++;
			}
			return { bulkDone: `Deleted ${n} recipe${n === 1 ? '' : 's'}${n < ids.length ? ` (${ids.length - n} locked)` : ''}.` };
		}
		return fail(400);
	}
};
