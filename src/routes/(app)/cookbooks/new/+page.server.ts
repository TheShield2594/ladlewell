import { fail, redirect } from '@sveltejs/kit';
import { cookbookHouseholds, readFilter, readHousehold, saveCookbook, severalHouseholds } from '$lib/server/cookbooks';
import { translate } from '$lib/i18n/core';
import { listTerms } from '$lib/server/recipes';
import { siteSettings } from '$lib/server/settings';

export const load = ({ locals }) => ({
	terms: { categories: listTerms('category', { visibleTo: locals.user!.householdId }), tags: listTerms('tag', { visibleTo: locals.user!.householdId }), tools: listTerms('tool', { visibleTo: locals.user!.householdId }) },
	households: severalHouseholds() ? cookbookHouseholds(locals.user!) : [],
	explore: siteSettings().publicExplore
});

export const actions = {
	default: async ({ request, locals }) => {
		const f = await request.formData();
		const householdId = readHousehold(f, locals.user!);
		if (householdId === false) return fail(400, { error: translate(locals.locale, 'That household no longer exists.') });
		const slug = saveCookbook({
			name: String(f.get('name') ?? ''), description: String(f.get('description') ?? '').trim(), filter: readFilter(f),
			householdId, public: f.get('public') === 'on'
		}, locals.user!.householdId);
		throw redirect(303, `/cookbooks/${slug}`);
	}
};
