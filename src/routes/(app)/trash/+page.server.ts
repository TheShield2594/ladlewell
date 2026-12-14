import { fail, redirect } from '@sveltejs/kit';
import { safeNext } from '$lib/server/next';
import { canEdit, listTrash, purgeRecipe, restoreRecipe, TRASH_DAYS, type TrashedRecipe } from '$lib/server/recipes';

export const load = ({ locals }) => {
	const items = listTrash(locals.user!.householdId);
	return { items: items.map((r) => ({ ...r, canEdit: canEdit(r, locals.user!) })), days: TRASH_DAYS };
};

/** The trashed recipes a form names (`id`, repeated, or `all`) that this person may change: restore and purge are guarded like delete. */
async function chosen(request: Request, locals: App.Locals): Promise<{ items: TrashedRecipe[]; form: FormData }> {
	const form = await request.formData();
	const all = listTrash(locals.user!.householdId).filter((r) => canEdit(r, locals.user!));
	if (form.get('all') === '1') return { items: all, form };
	const ids = new Set(form.getAll('id').map(String));
	return { items: all.filter((r) => ids.has(r.id)), form };
}

/** Where to go after a restore: a `next` path on this site, or back to the trash. */
const nextPath = (form: FormData) => {
	const n = String(form.get('next') ?? '');
	return n && safeNext(n) === n ? n : null;
};

export const actions = {
	restore: async ({ request, locals }) => {
		const { items, form } = await chosen(request, locals);
		if (!items.length) return fail(404);
		for (const r of items) restoreRecipe(r.id);
		const next = nextPath(form);
		if (next) throw redirect(303, next);
		return { restored: items.length };
	},
	purge: async ({ request, locals }) => {
		const { items } = await chosen(request, locals);
		if (!items.length) return fail(404);
		for (const r of items) purgeRecipe(r.id);
		return { purged: items.length };
	}
};
