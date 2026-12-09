import { fail } from '@sveltejs/kit';
import { aisleNames, deleteTerm, foods, mergeTerms, renameTerm, renameText, setAisle, termsWithCounts, units, type TermKind } from '$lib/server/organize';
import { translate } from '$lib/i18n/core';
import { DEFAULT_AISLES } from '$lib/server/shopping';

const TABS = ['categories', 'tags', 'tools', 'foods', 'units'] as const;
const KIND: Record<string, TermKind> = { categories: 'category', tags: 'tag', tools: 'tool' };

export const load = ({ url }) => {
	const tab = (TABS as readonly string[]).includes(url.searchParams.get('tab') ?? '') ? url.searchParams.get('tab')! : 'categories';
	return {
		tab,
		terms: KIND[tab] ? termsWithCounts(KIND[tab]) : [],
		foods: tab === 'foods' ? foods() : [],
		units: tab === 'units' ? units() : [],
		aisles: [...new Set([...DEFAULT_AISLES, ...aisleNames()])]
	};
};

export const actions = {
	renameTerm: async ({ request }) => {
		const f = await request.formData();
		renameTerm(String(f.get('id')), String(f.get('name') ?? ''));
	},
	mergeTerm: async ({ request, locals }) => {
		const f = await request.formData();
		const into = String(f.get('into') ?? '');
		if (!into) return fail(400, { error: translate(locals.locale, 'Pick what to merge into.') });
		mergeTerms(String(f.get('id')), into);
		return { done: translate(locals.locale, 'Merged.') };
	},
	deleteTerm: async ({ request }) => {
		deleteTerm(String((await request.formData()).get('id')));
	},
	renameText: async ({ request, locals }) => {
		const f = await request.formData();
		const column = f.get('column') === 'unit' ? 'unit' : 'food';
		const from = String(f.get('from') ?? '');
		const to = String(f.get('to') ?? '');
		if (from === to) return;
		const n = renameText(column, from, to);
		return { done: n === 1 ? translate(locals.locale, 'Changed {n} place.', { n }) : translate(locals.locale, 'Changed {n} places.', { n }) };
	},
	aisle: async ({ request }) => {
		const f = await request.formData();
		setAisle(String(f.get('food') ?? ''), String(f.get('aisle') ?? ''));
	}
};
