import { redirect } from '@sveltejs/kit';
import { readFilter, saveCookbook } from '$lib/server/cookbooks';
import { listTerms } from '$lib/server/recipes';

export const load = () => ({ terms: { categories: listTerms('category'), tags: listTerms('tag'), tools: listTerms('tool') } });

export const actions = {
	default: async ({ request }) => {
		const f = await request.formData();
		const slug = saveCookbook({ name: String(f.get('name') ?? ''), description: String(f.get('description') ?? '').trim(), filter: readFilter(f) });
		throw redirect(303, `/cookbooks/${slug}`);
	}
};
