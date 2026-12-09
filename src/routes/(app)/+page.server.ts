import { all } from '$lib/server/db';
import { listRecipes, listTerms } from '$lib/server/recipes';
import { isoDate } from '$lib/format';

export const load = ({ locals, url }) => {
	const p = url.searchParams;
	const today = new Date();
	const end = new Date(today);
	end.setDate(end.getDate() + 6);
	const plan = all<Record<string, any>>(
		`SELECT m.id, m.date, m.meal, m.title, m.note, r.slug, r.name, r.image, coalesce(r.total_minutes, r.prep_minutes + r.cook_minutes) AS minutes
		 FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id WHERE m.date BETWEEN ? AND ?
		 ORDER BY m.date, CASE m.meal WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'dinner' THEN 2 ELSE 3 END`,
		isoDate(today), isoDate(end)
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
