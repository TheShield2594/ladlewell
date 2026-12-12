import { error } from '@sveltejs/kit';
import { cookbook, toQuery } from '$lib/server/cookbooks';
import { getRecipe, listRecipes } from '$lib/server/recipes';
import { cookbookPdf, MAX_COOKBOOK_RECIPES } from '$lib/server/pdf';
import { siteSettings } from '$lib/server/settings';
import type { Recipe } from '$lib/types';

/** A whole cookbook as one PDF: title page, contents, then one recipe per page, A–Z. */
export const GET = async ({ params, locals }) => {
	const book = cookbook(params.slug, locals.user!);
	if (!book) throw error(404);
	const { items, total } = listRecipes(locals.user!.id, { ...toQuery(book.filter), sort: 'name', limit: MAX_COOKBOOK_RECIPES });
	const recipes = items.map((s) => getRecipe(s.id, locals.user!.id)).filter((r): r is Recipe => !!r);
	const pdf = await cookbookPdf(book, recipes, { site: siteSettings().name, locale: locals.locale, total });
	return new Response(pdf as BodyInit, {
		headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${book.slug}.pdf"`, 'cache-control': 'private, no-store' }
	});
};
