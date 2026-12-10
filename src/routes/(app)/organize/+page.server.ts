import { fail } from '@sveltejs/kit';
import { aisleNames, deleteTerm, foods, mergeTerms, renameTerm, renameText, setAisle, termsWithCounts, units, type TermKind } from '$lib/server/organize';
import { builtinAisles, deleteFoodRecord, deleteLabel, deleteUnitRecord, labels, renameLabel, saveFood, saveLabel, saveUnit } from '$lib/server/foods';
import { SEED_LANGUAGES, seedDefaults } from '$lib/server/seed';
import { translate } from '$lib/i18n/core';

import type { Permission } from '$lib/server/auth';

/** Categories, tags and tools need "organize"; foods, units and aisles need "manage" (data management). */
const denied = (locals: App.Locals, need: Permission) =>
	locals.user!.can[need] ? null : fail(403, { error: translate(locals.locale, 'You don’t have permission to do that.') });

const TABS = ['categories', 'tags', 'tools', 'foods', 'units', 'aisles'] as const;
const KIND: Record<string, TermKind> = { categories: 'category', tags: 'tag', tools: 'tool' };

export const load = ({ url, locals }) => {
	const tab = (TABS as readonly string[]).includes(url.searchParams.get('tab') ?? '') ? url.searchParams.get('tab')! : 'categories';
	return {
		tab,
		terms: KIND[tab] ? termsWithCounts(KIND[tab]) : [],
		foods: tab === 'foods' ? foods() : [],
		units: tab === 'units' ? units() : [],
		labels: labels(),
		aisles: [...new Set([...builtinAisles(), ...aisleNames()])],
		seedLanguages: SEED_LANGUAGES,
		allowed: KIND[tab] ? locals.user!.can.organize : locals.user!.can.manage,
		locale: locals.locale ?? 'en'
	};
};

const text = (f: FormData, k: string) => String(f.get(k) ?? '');

export const actions = {
	renameTerm: async ({ request, locals }) => {
		const no = denied(locals, 'organize');
		if (no) return no;
		const f = await request.formData();
		renameTerm(text(f, 'id'), text(f, 'name'));
	},
	mergeTerm: async ({ request, locals }) => {
		const no = denied(locals, 'organize');
		if (no) return no;
		const f = await request.formData();
		const into = text(f, 'into');
		if (!into) return fail(400, { error: translate(locals.locale, 'Pick what to merge into.') });
		mergeTerms(text(f, 'id'), into);
		return { done: translate(locals.locale, 'Merged.') };
	},
	deleteTerm: async ({ request, locals }) => {
		const no = denied(locals, 'organize');
		if (no) return no;
		deleteTerm(text(await request.formData(), 'id'));
	},
	renameText: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await request.formData();
		const column = f.get('column') === 'unit' ? 'unit' : 'food';
		const from = text(f, 'from');
		const to = text(f, 'to');
		if (from === to) return;
		const n = renameText(column, from, to);
		return { done: n === 1 ? translate(locals.locale, 'Changed {n} place.', { n }) : translate(locals.locale, 'Changed {n} places.', { n }) };
	},
	aisle: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await request.formData();
		setAisle(text(f, 'food'), text(f, 'aisle'));
	},
	food: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await request.formData();
		// A list field sent back unchanged keeps its entries as they were (one may contain a ";").
		const changed = (k: string) => (f.get(k) !== f.get(`${k}Was`) ? { [k]: f.get(k) } : {});
		saveFood(text(f, 'name'), { plural: f.get('plural'), ...changed('aliases'), ...changed('substitutes'), onHand: f.get('onHand') === 'on' });
		return { done: translate(locals.locale, 'Saved.') };
	},
	unit: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await request.formData();
		saveUnit(text(f, 'name'), {
			plural: f.get('plural'), abbreviation: f.get('abbreviation'), ...(f.get('aliases') !== f.get('aliasesWas') ? { aliases: f.get('aliases') } : {}),
			useAbbreviation: f.get('useAbbreviation') === 'on', fraction: f.get('fraction') === 'on'
		});
		return { done: translate(locals.locale, 'Saved.') };
	},
	forgetFood: async ({ request, locals }) => denied(locals, 'manage') ?? deleteFoodRecord(text(await request.formData(), 'name')),
	forgetUnit: async ({ request, locals }) => denied(locals, 'manage') ?? deleteUnitRecord(text(await request.formData(), 'name')),
	label: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await request.formData();
		const from = text(f, 'from');
		const name = text(f, 'name').trim();
		if (from && name && from !== name) renameLabel(from, name);
		saveLabel(name || from, text(f, 'color') || null);
	},
	deleteLabel: async ({ request, locals }) => denied(locals, 'manage') ?? deleteLabel(text(await request.formData(), 'name')),
	seed: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await request.formData();
		const lang = text(f, 'lang');
		if (!SEED_LANGUAGES.includes(lang)) return fail(400);
		const n = seedDefaults(lang, { foods: f.get('foods') === 'on', units: f.get('units') === 'on', labels: true });
		return { done: n === 1 ? translate(locals.locale, 'Added {n} record.', { n }) : translate(locals.locale, 'Added {n} records.', { n }) };
	}
};

