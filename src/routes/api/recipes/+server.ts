import { json } from '@sveltejs/kit';
import { listRecipes } from '$lib/server/recipes';

export const GET = ({ url, locals }) => {
	const p = url.searchParams;
	return json(
		listRecipes(locals.user!.id, {
			q: p.get('q') ?? undefined,
			tag: p.get('tag') ?? undefined,
			category: p.get('category') ?? undefined,
			favorites: p.get('favorites') === '1',
			sort: (p.get('sort') as never) ?? 'recent',
			limit: Math.min(Number(p.get('limit') ?? 60), 200),
			offset: Number(p.get('offset') ?? 0)
		})
	);
};
