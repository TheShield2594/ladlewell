import { cookbooks, toQuery } from '$lib/server/cookbooks';
import { listRecipes } from '$lib/server/recipes';
import { run } from '$lib/server/db';

export const load = ({ locals }) => ({
	books: cookbooks().map((c) => {
		const res = listRecipes(locals.user!.id, { ...toQuery(c.filter), limit: 4 });
		return { ...c, total: res.total, covers: res.items.map((r) => r.image) };
	})
});

export const actions = {
	move: async ({ request }) => {
		const f = await request.formData();
		const ids = f.getAll('order').map(String);
		ids.forEach((id, i) => run('UPDATE cookbooks SET position = ? WHERE id = ?', i, id));
	}
};
