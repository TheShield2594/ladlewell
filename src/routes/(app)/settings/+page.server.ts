import { isEmail } from '$lib/email';
import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { apiTokens, changePassword, emailTaken, MIN_PASSWORD, passwordMatches, revokeApiToken, setLocale, updateProfile } from '$lib/server/accounts';
import { createApiToken, usernameProblem } from '$lib/server/auth';
import { kitchenStats } from '$lib/server/recipes';
import { clearIcalToken, icalToken, rotateIcalToken } from '$lib/server/ical';
import { beginTwoFactor, checkSettingsCode, settingsCodeWait, pendingTwoFactor, confirmTwoFactor, disableTwoFactor, renewRecoveryCodes, twoFactorStatus } from '$lib/server/two-factor';
import { get } from '$lib/server/db';
import { siteSettings } from '$lib/server/settings';

/** Two-step sign-in guards the password form, so it's offered to people who sign in with one (OIDC and proxy accounts don't). */
const usesPasswordForm = (userId: string) => {
	const p = get<{ p: string | null }>('SELECT auth_provider AS p FROM users WHERE id = ?', userId)?.p;
	return !p || p === 'ldap';
};

/** Null when the code is right; otherwise the answer to give (a wrong code, or a wait after too many). */
function settingsCodeRefused(locals: App.Locals, code: string) {
	const userId = locals.user!.id;
	if (checkSettingsCode(userId, code)) return null;
	const n = settingsCodeWait(userId);
	return fail(n ? 429 : 400, {
		totpOffError: n
			? n === 1
				? translate(locals.locale, 'Too many wrong codes. Try again in {n} minute.', { n })
				: translate(locals.locale, 'Too many wrong codes. Try again in {n} minutes.', { n })
			: translate(locals.locale, 'That code isn’t right. Try the newest one from your app.')
	});
}

export const load = ({ locals }) => ({
	tokens: apiTokens(locals.user!.id),
	ical: icalToken(locals.user!.id),
	stats: kitchenStats(locals.user!.householdId),
	twoFactor: usesPasswordForm(locals.user!.id) ? twoFactorStatus(locals.user!.id) : null
});

export const actions = {
	twoFactorStart: async ({ locals }) => {
		if (!usesPasswordForm(locals.user!.id)) return fail(400);
		const setup = beginTwoFactor(locals.user!.id, locals.user!.email, siteSettings().name);
		return setup ? { totpSetup: setup } : fail(409);
	},
	twoFactorConfirm: async ({ request, locals }) => {
		const f = await request.formData();
		const codes = confirmTwoFactor(locals.user!.id, String(f.get('code') ?? ''));
		if (!codes) return fail(400, { totpSetup: pendingTwoFactor(locals.user!.id, locals.user!.email, siteSettings().name), totpError: translate(locals.locale, 'That code isn’t right. Try the newest one from your app.') });
		return { recoveryCodes: codes };
	},
	// Turning it off or replacing the recovery codes takes a code, so a forgotten open session isn't enough.
	twoFactorOff: async ({ request, locals }) => {
		const wrong = settingsCodeRefused(locals, String((await request.formData()).get('code') ?? ''));
		if (wrong) return wrong;
		disableTwoFactor(locals.user!.id);
		return { totpOff: true };
	},
	twoFactorCodes: async ({ request, locals }) => {
		const wrong = settingsCodeRefused(locals, String((await request.formData()).get('code') ?? ''));
		if (wrong) return wrong;
		return { recoveryCodes: renewRecoveryCodes(locals.user!.id) };
	},
	profile: async ({ request, locals }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		if (!name || !isEmail(email)) return fail(400, { profileError: translate(locals.locale, 'Name and a valid email, please.') });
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
