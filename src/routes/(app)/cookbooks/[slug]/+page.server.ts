import { error, fail, redirect } from '@sveltejs/kit';
import { cookbook, cookbookHouseholds, deleteCookbook, mayChangeCookbook, readFilter, readHousehold, saveCookbook, severalHouseholds, toQuery } from '$lib/server/cookbooks';
import { pdfLeavesOut } from '$lib/server/pdf';
import { siteSettings } from '$lib/server/settings';
import { listRecipes, listTerms } from '$lib/server/recipes';
import { householdName } from '$lib/server/households';
import { translate } from '$lib/i18n/core';

/** The cookbook, if this person may change it. */
function mine(slug: string, locals: App.Locals) {
	const book = cookbook(slug, locals.user!);
	if (!book) throw error(404);
	if (!mayChangeCookbook(book.id, locals.user!)) throw error(403, translate(locals.locale, 'You don’t have permission to do that.'));
	return book;
}

export const load = ({ params, locals, url }) => {
	const book = cookbook(params.slug, locals.user!);
	if (!book) throw error(404, translate(locals.locale, 'Cookbook not found'));
	const results = listRecipes(locals.user!.id, { ...toQuery(book.filter), sort: (url.searchParams.get('sort') as never) ?? 'name', limit: 200 });
	const canChange = mayChangeCookbook(book.id, locals.user!);
	return {
		book,
		results,
		// Names and descriptions say what language a book is in without reading every recipe.
		pdfGaps: pdfLeavesOut(book.name, book.description, ...results.items.flatMap((r) => [r.name, r.description])),
		terms: { categories: listTerms('category', { visibleTo: locals.user!.householdId }), tags: listTerms('tag', { visibleTo: locals.user!.householdId }), tools: listTerms('tool', { visibleTo: locals.user!.householdId }) },
		canChange,
		editing: canChange && url.searchParams.has('edit'),
		households: severalHouseholds() ? cookbookHouseholds(locals.user!) : [],
		householdName: book.householdId ? householdName(book.householdId) : '',
		explore: siteSettings().publicExplore
	};
};

export const actions = {
	save: async ({ request, params, locals }) => {
		const book = mine(params.slug, locals);
		const f = await request.formData();
		const householdId = readHousehold(f, locals.user!);
		if (householdId === false) return fail(400, { error: translate(locals.locale, 'That household no longer exists.') });
		const slug = saveCookbook({
			id: book.id, name: String(f.get('name') ?? ''), description: String(f.get('description') ?? '').trim(), filter: readFilter(f),
			householdId, public: f.get('public') === 'on'
		});
		throw redirect(303, `/cookbooks/${slug}`);
	},
	delete: async ({ params, locals }) => {
		const book = mine(params.slug, locals);
		deleteCookbook(book.id);
		throw redirect(303, '/cookbooks');
	}
};
