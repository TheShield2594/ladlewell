import { cookbooks, cookbook as findCookbook, toQuery, type Cookbook } from './cookbooks';
import { getRecipe, isPublic, listRecipes, listTerms, queryFromParams, type ListQuery } from './recipes';
import { siteSettings } from './settings';
import type { Ingredient, Recipe } from '$lib/types';

/**
 * The public explore pages: read-only, for people who aren't signed in, and only when an admin turns them on.
 * Everything here goes through these functions, which show recipes with the Public setting on and cookbooks
 * marked public, and leave out who added, rated or cooked anything.
 */
export const exploreEnabled = () => siteSettings().publicExplore;

/** Recipes per explore page */
export const EXPLORE_PAGE = 48;
/** The ?page= of a URL as a whole number from 1 to 10000; anything else is page 1. */
export function pageNumber(params: URLSearchParams) {
	const n = Number(params.get('page'));
	return Number.isSafeInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}
export const pageOffset = (params: URLSearchParams) => (pageNumber(params) - 1) * EXPLORE_PAGE;

/** A recipe summary without anyone's rating or favorite. */
const strip = <T extends { rating: number | null; favorite: boolean }>(r: T) => ({ ...r, rating: null, favorite: false });

/** Public recipes for a search from the URL (q, tag, category, tool, food, sort). */
export function exploreRecipes(params: URLSearchParams, page: { limit?: number; offset?: number } = {}, within: ListQuery = {}) {
	if (!exploreEnabled()) return null;
	const { q, tags, categories, tools, foods, tagsAll, categoriesAll, toolsAll, foodsAll, sort, seed } = queryFromParams(params);
	const query: ListQuery = {
		...within, q: [within.q, q].filter(Boolean).join(' ') || undefined,
		tags: [...(within.tags ?? []), ...tags], categories: [...(within.categories ?? []), ...categories], tools: [...(within.tools ?? []), ...tools], foods,
		// A cookbook keeps its own match mode; the URL's applies to plain searches.
		...(within.requireAll === undefined ? { tagsAll, categoriesAll, toolsAll, foodsAll } : {}),
		sort: sort === 'rating' || sort === 'made' ? 'name' : sort, seed,
		favorites: false, favoritesOf: null, ratingsOf: null, publicOnly: true,
		limit: Math.min(Math.max(1, page.limit ?? 48), 200), offset: Math.max(0, page.offset ?? 0)
	};
	const res = listRecipes(null, query);
	return { total: res.total, items: res.items.map(strip) };
}

/** The categories, tags and tools public recipes use (others stay hidden). */
export const exploreTerms = () =>
	exploreEnabled() ? { categories: listTerms('category', { publicOnly: true }), tags: listTerms('tag', { publicOnly: true }), tools: listTerms('tool', { publicOnly: true }) } : null;

/** One public recipe, as the explore page shows it; null when it's private, missing, or explore is off. */
export function exploreRecipe(slug: string) {
	if (!exploreEnabled()) return null;
	const r = getRecipe(slug, null);
	return r && isPublic(r.id) ? publicRecipe(r) : null;
}

/**
 * What anyone without an account may see of a recipe (the explore pages and share links): no one's ratings,
 * settings or who added it, nutrition only when it's shown, and sub-recipe links only to other public recipes.
 */
export function publicRecipe(r: Recipe) {
	const ingredients = r.ingredients.map(({ refSlug, refName, ...i }): Ingredient =>
		refSlug && isPublic(refSlug) ? { ...i, refSlug, refName } : refName && !i.food ? { ...i, food: refName } : i
	);
	return {
		slug: r.slug, name: r.name, description: r.description, image: r.image, sourceUrl: r.sourceUrl,
		prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes, totalMinutes: r.totalMinutes, servings: r.servings, yieldText: r.yieldText, cookTemp: r.cookTemp,
		nutrition: r.settings.hideNutrition ? null : r.nutrition,
		ingredients,
		steps: r.steps.map(({ text, section, timerSeconds }) => ({ text, section, timerSeconds })),
		notes: r.notes, tags: r.tags, categories: r.categories, tools: r.tools
	};
}
export type PublicRecipe = ReturnType<typeof publicRecipe>;

const publicBook = (c: Cookbook) => ({ slug: c.slug, name: c.name, description: c.description });

/** Cookbooks marked public, with how many public recipes each holds and a few of their photos. */
export function exploreCookbooks() {
	if (!exploreEnabled()) return null;
	return cookbooks()
		.filter((c) => c.public)
		.map((c) => {
			// Favorites are personal, so a cookbook of them holds nothing here (as on its own page).
			const res = c.filter.favorites ? { total: 0, items: [] } : listRecipes(null, { ...toQuery(c.filter), favorites: false, publicOnly: true, limit: 4 });
			return { ...publicBook(c), total: res.total, covers: res.items.map((r) => r.image) };
		});
}

/** A public cookbook and its public recipes. A cookbook that keeps someone's favorites shows nothing: favorites are personal. */
export function exploreCookbook(slug: string, params: URLSearchParams) {
	if (!exploreEnabled()) return null;
	const c = findCookbook(slug);
	if (!c?.public) return null;
	const within = { ...toQuery(c.filter), requireAll: !!c.filter.requireAll, favorites: false };
	// Only the sort comes from the URL: the cookbook's own filter decides what's in it.
	const sort = new URLSearchParams({ sort: params.get('sort') ?? 'name' });
	const results = c.filter.favorites ? { total: 0, items: [] } : exploreRecipes(sort, { limit: EXPLORE_PAGE, offset: pageOffset(params) }, within)!;
	return { book: publicBook(c), results };
}
