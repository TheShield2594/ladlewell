import { tokenDays } from '$lib/server/sign-in-ways';
import { isEmail } from '$lib/email';
import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { apiTokens, changePassword, emailTaken, hasPassword, MIN_PASSWORD, passwordMatches, revokeApiToken, setLocale, updateProfile } from '$lib/server/accounts';
import { createApiToken, endOtherSessions, usernameProblem } from '$lib/server/auth';
import { limiter } from '$lib/server/limiter';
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

/** Wrong current passwords typed here, per person. */
const wrongPasswords = limiter(5, 15);

/** What's wrong with the current password a form sent, or null when it's right. */
function passwordRefused(locals: App.Locals, typed: string): string | null {
	const id = locals.user!.id;
	if (wrongPasswords.full(id)) return translate(locals.locale, 'Too many tries. Try again later.');
	if (passwordMatches(id, typed)) {
		wrongPasswords.clear(id);
		return null;
	}
	wrongPasswords.take(id);
	return translate(locals.locale, 'Current password is wrong.');
}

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
	hasPassword: hasPassword(locals.user!.id),
	tokens: apiTokens(locals.user!.id),
	tokenDays: tokenDays(locals.user!.id),
	ical: icalToken(locals.user!.id),
	stats: kitchenStats(locals.user!.householdId),
	twoFactor: usesPasswordForm(locals.user!.id) ? twoFactorStatus(locals.user!.id) : null
});

export const actions = {
	// Setting it up takes the password: whoever has the phone afterwards can keep the owner out.
	twoFactorStart: async ({ request, locals }) => {
		if (!usesPasswordForm(locals.user!.id)) return fail(400);
		const wrong = hasPassword(locals.user!.id) ? passwordRefused(locals, String((await request.formData()).get('current') ?? '')) : null;
		if (wrong) return fail(400, { totpStartError: wrong });
		const setup = beginTwoFactor(locals.user!.id, locals.user!.email, siteSettings().name);
		return setup ? { totpSetup: setup } : fail(409);
	},
	twoFactorConfirm: async ({ request, locals, cookies }) => {
		const f = await request.formData();
		const secret = String(f.get('secret') ?? '');
		const codes = confirmTwoFactor(locals.user!.id, String(f.get('code') ?? ''), Date.now(), secret);
		const pending = codes ? null : pendingTwoFactor(locals.user!.id, locals.user!.email, siteSettings().name);
		// The key is shown again only to the page that already had it.
		if (!codes) return fail(400, { totpSetup: pending?.secret === secret ? pending : undefined, totpError: translate(locals.locale, 'That code isn’t right. Try the newest one from your app.') });
		// Sessions from before took only the password.
		endOtherSessions(cookies, locals.user!.id);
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
		// The email is where reset links go, so changing it takes the password.
		if (email.toLowerCase() !== locals.user!.email.toLowerCase() && hasPassword(locals.user!.id)) {
			const current = String(f.get('current') ?? '');
			const wrong = current ? passwordRefused(locals, current) : translate(locals.locale, 'Type your current password to change your email.');
			if (wrong) return fail(400, { profileError: wrong });
		}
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
	password: async ({ request, locals, cookies, url }) => {
		const f = await request.formData();
		const wrong = passwordRefused(locals, String(f.get('current') ?? ''));
		if (wrong) return fail(400, { pwError: wrong });
		const next = String(f.get('next') ?? '');
		if (next.length < MIN_PASSWORD) return fail(400, { pwError: translate(locals.locale, 'Use at least 8 characters.') });
		changePassword(locals.user!.id, next, cookies, url.protocol === 'https:');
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
