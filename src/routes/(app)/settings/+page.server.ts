import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { apiTokens, changePassword, emailTaken, MIN_PASSWORD, passwordMatches, revokeApiToken, setLocale, updateProfile } from '$lib/server/accounts';
import { createApiToken, usernameProblem } from '$lib/server/auth';
import { kitchenStats } from '$lib/server/recipes';
import { clearIcalToken, icalToken, rotateIcalToken } from '$lib/server/ical';

export const load = ({ locals }) => ({
	tokens: apiTokens(locals.user!.id),
	ical: icalToken(locals.user!.id),
	stats: kitchenStats(locals.user!.householdId)
});

export const actions = {
	profile: async ({ request, locals }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		if (!name || !email.includes('@')) return fail(400, { profileError: translate(locals.locale, 'Name and a valid email, please.') });
		if (emailTaken(email, locals.user!.id)) return fail(400, { profileError: translate(locals.locale, 'Someone already uses that email.') });
		const username = String(f.get('username') ?? '').trim();
		if (!username) return fail(400, { profileError: translate(locals.locale, 'Choose a user name.') });
		const bad = usernameProblem(username, locals.locale, locals.user!.id);
		if (bad) return fail(400, { profileError: bad });
		updateProfile(locals.user!.id, { name, email, username });
		return { profileSaved: true };
	},
	language: async ({ request, locals }) => {
		const l = String((await request.formData()).get('locale') ?? '');
		setLocale(locals.user!.id, l);
		return { languageSaved: true };
	},
	password: async ({ request, locals, cookies }) => {
		const f = await request.formData();
		if (!passwordMatches(locals.user!.id, String(f.get('current') ?? ''))) return fail(400, { pwError: translate(locals.locale, 'Current password is wrong.') });
		const next = String(f.get('next') ?? '');
		if (next.length < MIN_PASSWORD) return fail(400, { pwError: translate(locals.locale, 'Use at least 8 characters.') });
		changePassword(locals.user!.id, next, cookies);
		return { pwSaved: true };
	},
	token: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '').trim();
		return { newToken: createApiToken(locals.user!.id, name || translate(locals.locale, 'API token')) };
	},
	revoke: async ({ request, locals }) => {
		revokeApiToken(locals.user!.id, String((await request.formData()).get('id')));
	},
	ical: async ({ locals }) => {
		rotateIcalToken(locals.user!.id);
	},
	icalOff: async ({ locals }) => {
		clearIcalToken(locals.user!.id);
	}
};
