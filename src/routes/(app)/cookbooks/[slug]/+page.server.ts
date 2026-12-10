import { error, redirect } from '@sveltejs/kit';
import { cookbook, readFilter, readHousehold, saveCookbook, toQuery } from '$lib/server/cookbooks';
import { all } from '$lib/server/db';
import { siteSettings } from '$lib/server/settings';
import { listRecipes, listTerms } from '$lib/server/recipes';
import { run } from '$lib/server/db';
import { translate } from '$lib/i18n/core';

export const load = ({ params, locals, url }) => {
	const book = cookbook(params.slug, locals.user!);
	if (!book) throw error(404, translate(locals.locale, 'Cookbook not found'));
	return {
		book,
		results: listRecipes(locals.user!.id, { ...toQuery(book.filter), sort: (url.searchParams.get('sort') as never) ?? 'name', limit: 200 }),
		terms: { categories: listTerms('category'), tags: listTerms('tag'), tools: listTerms('tool') },
		editing: url.searchParams.has('edit'),
		households: all<{ id: string; name: string }>('SELECT id, name FROM households ORDER BY created_at'),
		explore: siteSettings().publicExplore
	};
};

export const actions = {
	save: async ({ request, params, locals }) => {
		const book = cookbook(params.slug, locals.user!);
		if (!book) throw error(404);
		const f = await request.formData();
		const slug = saveCookbook({
			id: book.id, name: String(f.get('name') ?? ''), description: String(f.get('description') ?? '').trim(), filter: readFilter(f),
			householdId: readHousehold(f, locals.user!), public: f.get('public') === 'on'
		});
		throw redirect(303, `/cookbooks/${slug}`);
	},
	delete: async ({ params, locals }) => {
		const book = cookbook(params.slug, locals.user!);
		if (!book) throw error(404);
		run('DELETE FROM cookbooks WHERE id = ?', book.id);
		throw redirect(303, '/cookbooks');
	}
};
