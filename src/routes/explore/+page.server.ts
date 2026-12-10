import { EXPLORE_PAGE, exploreRecipes, exploreTerms, pageNumber, pageOffset } from '$lib/server/explore';

export const load = ({ url }) => {
	const p = url.searchParams;
	const page = pageNumber(p);
	return {
		results: exploreRecipes(p, { limit: EXPLORE_PAGE, offset: pageOffset(p) })!,
		perPage: EXPLORE_PAGE,
		terms: exploreTerms()!,
		page,
		q: p.get('q') ?? '',
		category: p.get('category') ?? '',
		tag: p.get('tag') ?? '',
		sort: p.get('sort') ?? 'recent'
	};
};
