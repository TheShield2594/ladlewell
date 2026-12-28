import { fail } from '@sveltejs/kit';
import { isoDate } from '$lib/format';
import { ensureList, lists } from '$lib/server/shopping';
import { listTerms } from '$lib/server/recipes';
import {
	addPantryText, kitchenTools, pantryItems, pantryLocations, recipeIdeas, removePantryItem, restock, restorePantryItem, setKitchenTools, updatePantryItem, useOne
} from '$lib/server/pantry';

export const load = ({ url, locals }) => {
	const hid = locals.user!.householdId;
	const extra = (url.searchParams.get('with') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
	const tools = kitchenTools(hid);
	return {
		tools, today: isoDate(new Date()),
		allTools: listTerms('tool', { visibleTo: locals.user!.householdId }),
		items: pantryItems(hid),
		locations: pantryLocations(hid),
		lists: lists(hid),
		ideas: recipeIdeas(hid, extra, tools),
		extra
	};
};

const num = (v: FormDataEntryValue | null) => (v == null || v === '' ? null : Number(v));
const str = (v: FormDataEntryValue | null) => (v == null ? null : String(v));

export const actions = {
	tools: async ({ request, locals }) => {
		const f = await request.formData();
		const known = new Set(listTerms('tool', { visibleTo: locals.user!.householdId }).map((t) => t.slug));
		const owned = [...new Set(f.getAll('tool').map(String))].filter((s) => known.has(s));
		setKitchenTools(locals.user!.householdId, { owned, hideMissing: f.get('hideMissing') === 'on' });
		return { toolsSaved: true };
	},
	add: async ({ request, locals }) => {
		const f = await request.formData();
		if (!addPantryText(locals.user!.householdId, String(f.get('text') ?? ''), { location: str(f.get('location')), expires_on: str(f.get('expires')) })) return fail(400);
	},
	save: async ({ request, locals }) => {
		const f = await request.formData();
		updatePantryItem(locals.user!.householdId, String(f.get('id')), {
			food: String(f.get('food') ?? ''), quantity: num(f.get('quantity')), unit: str(f.get('unit')), minimum_quantity: num(f.get('minimum')),
			location: str(f.get('location')), expires_on: str(f.get('expires')), note: str(f.get('note'))
		});
	},
	use: async ({ request, locals }) => {
		useOne(locals.user!.householdId, String((await request.formData()).get('id')));
	},
	remove: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		const name = removePantryItem(locals.user!.householdId, id);
		if (name !== null) return { removed: { ids: [id], name } };
	},
	restore: async ({ request, locals }) => {
		if (!restorePantryItem(locals.user!.householdId, String((await request.formData()).get('id')))) return fail(404, { gone: true });
	},
	restock: async ({ request, locals }) => {
		const f = await request.formData();
		const listId = ensureList(locals.user!.householdId, String(f.get('list') || ''));
		return { restocked: restock(locals.user!.householdId, listId), listId };
	}
};
