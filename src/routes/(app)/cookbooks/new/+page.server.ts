import { redirect } from '@sveltejs/kit';
import { readFilter, readHousehold, saveCookbook } from '$lib/server/cookbooks';
import { listTerms } from '$lib/server/recipes';
import { all } from '$lib/server/db';
import { siteSettings } from '$lib/server/settings';

export const load = () => ({
	terms: { categories: listTerms('category'), tags: listTerms('tag'), tools: listTerms('tool') },
	households: all<{ id: string; name: string }>('SELECT id, name FROM households ORDER BY created_at'),
	explore: siteSettings().publicExplore
});

export const actions = {
	default: async ({ request, locals }) => {
		const f = await request.formData();
		const slug = saveCookbook({
			name: String(f.get('name') ?? ''), description: String(f.get('description') ?? '').trim(), filter: readFilter(f),
			householdId: readHousehold(f, locals.user!), public: f.get('public') === 'on'
		});
		throw redirect(303, `/cookbooks/${slug}`);
	}
};
