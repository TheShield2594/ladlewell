import { fail } from '@sveltejs/kit';
import { aisleNames, deleteTerm, foods, mergeTerms, renameTerm, renameText, setAisle, termsWithCounts, units, type TermKind } from '$lib/server/organize';
import { NUTRIENTS } from '$lib/costing';
import { currency } from '$lib/server/costing';
import { LookupError, lookupNutrition } from '$lib/server/nutrition-lookup';
import { builtinAisles, deleteFoodRecord, foodRecord, deleteLabel, deleteUnitRecord, labels, renameLabel, saveFood, saveLabel, saveUnit } from '$lib/server/foods';
import { SEED_LANGUAGES, seedDefaults } from '$lib/server/seed';
import { mayEditRecords, reachOf } from '$lib/server/households';
import { localT } from '$lib/i18n/core';
import { form } from '$lib/server/form';

import type { Permission } from '$lib/server/auth';
import { refused } from '$lib/server/guards';

/** Categories, tags and tools need "organize"; foods, units and aisles need "manage" (data management). */
const denied = (locals: App.Locals, need: Permission) => ((need === 'manage' ? mayEditRecords(locals.user!) : locals.user!.can[need]) ? null : refused(locals));

const TABS = ['categories', 'tags', 'tools', 'foods', 'units', 'aisles'] as const;
const KIND: Record<string, TermKind> = { categories: 'category', tags: 'tag', tools: 'tool' };

export const load = ({ url, locals }) => {
	const tab = (TABS as readonly string[]).includes(url.searchParams.get('tab') ?? '') ? url.searchParams.get('tab')! : 'categories';
	const q = url.searchParams.get('q') ?? '';
	const reach = reachOf(locals.user!);
	const found = tab === 'foods' ? foods({ q, reach, page: Number(url.searchParams.get('page')) }) : null;
	return {
		tab,
		q,
		terms: KIND[tab] ? termsWithCounts(KIND[tab], reach) : [],
		foods: found?.items ?? [],
		page: found?.page ?? 1,
		pages: found?.pages ?? 1,
		units: tab === 'units' ? units(reach) : [],
		labels: labels(),
		aisles: [...new Set([...builtinAisles(), ...aisleNames(reach)])],
		seedLanguages: SEED_LANGUAGES,
		allowed: KIND[tab] ? locals.user!.can.organize : mayEditRecords(locals.user!),
		locale: locals.locale ?? 'en',
		currency: currency()
	};
};

export const actions = {
	renameTerm: async ({ request, locals }) => {
		const no = denied(locals, 'organize');
		if (no) return no;
		const f = await form(request);
		renameTerm(f.text('id'), f.text('name'), reachOf(locals.user!));
	},
	mergeTerm: async ({ request, locals }) => {
		const no = denied(locals, 'organize');
		if (no) return no;
		const f = await form(request);
		const t = localT(locals);
		const into = f.text('into');
		if (!into) return fail(400, { error: t('Pick what to merge into.') });
		mergeTerms(f.text('id'), into, reachOf(locals.user!));
		return { done: t('Merged.') };
	},
	deleteTerm: async ({ request, locals }) => {
		const no = denied(locals, 'organize');
		if (no) return no;
		deleteTerm((await form(request)).text('id'), reachOf(locals.user!));
	},
	renameText: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await form(request);
		const t = localT(locals);
		const column = f.text('column') === 'unit' ? 'unit' : 'food';
		const from = f.text('from');
		const to = f.text('to');
		if (from === to) return;
		const n = renameText(column, from, to, reachOf(locals.user!));
		return { done: n === 1 ? t('Changed {n} place.', { n }) : t('Changed {n} places.', { n }) };
	},
	aisle: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await form(request);
		setAisle(f.text('food'), f.text('aisle'), reachOf(locals.user!));
	},
	food: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await form(request);
		const t = localT(locals);
		// A list field sent back unchanged keeps its entries as they were (one may contain a ";").
		const changed = (k: string) => (f.get(k) !== f.get(`${k}Was`) ? { [k]: f.get(k) } : {});
		saveFood(f.text('name'), {
			plural: f.text('plural'), ...changed('aliases'), ...changed('substitutes'), onHand: f.on('onHand'),
			// Unticked "set by hand": worked out from the name again.
			allergens: f.on('allergensSet') ? f.list('allergen') : null,
			diet: f.text('diet') || null,
			price: { amount: f.text('priceAmount'), quantity: f.text('priceQuantity'), unit: f.text('priceUnit') },
			per100g: Object.fromEntries(NUTRIENTS.map((k) => [k, f.text(`n_${k}`)])),
			gramsEach: f.text('gramsEach'),
			gramsPerMl: f.text('gramsPerMl')
		});
		return { done: t('Saved.') };
	},
	/** Nutrition from USDA for the open food editor to fill in; nothing is saved until Save. */
	lookupFood: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await form(request);
		const t = localT(locals);
		const name = f.text('name');
		try {
			const m = await lookupNutrition(foodRecord(name)?.name ?? name);
			if (!m) return fail(404, { lookupFor: name, lookupError: t('USDA has nothing for “{name}”. Try another name for it, or enter the values from a label.', { name }) });
			return { lookupFor: name, lookup: m };
		} catch (e) {
			const rate = e instanceof LookupError && e.message === 'rate';
			return fail(502, { lookupFor: name, lookupError: rate ? t('USDA is limiting lookups right now. Try again later, or set USDA_API_KEY.') : t('Couldn’t reach USDA FoodData Central.') });
		}
	},
	unit: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await form(request);
		const t = localT(locals);
		saveUnit(f.text('name'), {
			plural: f.text('plural'), abbreviation: f.text('abbreviation'), ...(f.get('aliases') !== f.get('aliasesWas') ? { aliases: f.get('aliases') } : {}),
			useAbbreviation: f.on('useAbbreviation'), fraction: f.on('fraction')
		});
		return { done: t('Saved.') };
	},
	forgetFood: async ({ request, locals }) => denied(locals, 'manage') ?? deleteFoodRecord((await form(request)).text('name')),
	forgetUnit: async ({ request, locals }) => denied(locals, 'manage') ?? deleteUnitRecord((await form(request)).text('name')),
	label: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await form(request);
		const from = f.text('from');
		const name = f.trimmed('name');
		if (from && name && from !== name) renameLabel(from, name, reachOf(locals.user!));
		saveLabel(name || from, f.text('color') || null);
	},
	deleteLabel: async ({ request, locals }) => denied(locals, 'manage') ?? deleteLabel((await form(request)).text('name'), reachOf(locals.user!)),
	seed: async ({ request, locals }) => {
		const no = denied(locals, 'manage');
		if (no) return no;
		const f = await form(request);
		const t = localT(locals);
		const lang = f.text('lang');
		if (!SEED_LANGUAGES.includes(lang)) return fail(400);
		const n = seedDefaults(lang, { foods: f.on('foods'), units: f.on('units'), labels: true });
		return { done: n === 1 ? t('Added {n} record.', { n }) : t('Added {n} records.', { n }) };
	}
};
