import { exploreRecipes, exploreTerms } from '$lib/server/explore';

export const load = ({ url }) => {
	const p = url.searchParams;
	const page = Math.max(1, Math.floor(Number(p.get('page'))) || 1);
	return {
		results: exploreRecipes(p, { limit: 48, offset: (page - 1) * 48 })!,
		terms: exploreTerms()!,
		page,
		q: p.get('q') ?? '',
		category: p.get('category') ?? '',
		tag: p.get('tag') ?? '',
		sort: p.get('sort') ?? 'recent'
	};
};
