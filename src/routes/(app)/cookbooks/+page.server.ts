import { cookbooks, reorderCookbooks, toQuery } from '$lib/server/cookbooks';
import { listRecipes } from '$lib/server/recipes';

export const load = ({ locals }) => ({
	books: cookbooks(locals.user!).map((c) => {
		const res = listRecipes(locals.user!.id, { ...toQuery(c.filter), limit: 4 });
		return { ...c, total: res.total, covers: res.items.map((r) => r.image) };
	})
});

export const actions = {
	move: async ({ request, locals }) => {
		reorderCookbooks(locals.user!, (await request.formData()).getAll('order').map(String));
	}
};
