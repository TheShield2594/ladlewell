import { fail } from '@sveltejs/kit';
import { all } from '$lib/server/db';
import { deleteEntry, householdTimeline, updateEntry } from '$lib/server/journal';
import { isoDate } from '$lib/format';

const PAGE = 50;

export const load = ({ locals, url }) => {
	const p = url.searchParams;
	const filters = { kind: p.get('kind') ?? '', person: p.get('person') ?? '', q: p.get('q') ?? '', from: p.get('from') ?? '', to: p.get('to') ?? '' };
	const page = Math.max(1, Number(p.get('page')) || 1);
	const hid = locals.user!.householdId;
	const { items, total } = householdTimeline(hid, locals.user!, { ...filters, limit: PAGE, offset: (page - 1) * PAGE });
	return {
		items, total, page, pages: Math.max(1, Math.ceil(total / PAGE)), filters, today: isoDate(new Date()),
		people: all<{ id: string; name: string }>('SELECT id, name FROM users WHERE household_id = ? ORDER BY name COLLATE NOCASE', hid)
	};
};

export const actions = {
	edit: async ({ request, locals }) => {
		const f = await request.formData();
		if (!updateEntry(String(f.get('id')), locals.user!, { body: String(f.get('body') ?? ''), day: String(f.get('day') ?? '') })) return fail(403);
		return { saved: true };
	},
	remove: async ({ request, locals }) => {
		if (!deleteEntry(String((await request.formData()).get('id')), locals.user!)) return fail(403);
	}
};
