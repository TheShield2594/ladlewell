import { fail } from '@sveltejs/kit';
import { isLocale, translate } from '$lib/i18n/core';
import { all, get, run } from '$lib/server/db';
import { createApiToken, endOtherSessions, hashPassword, usernameProblem, verifyPassword } from '$lib/server/auth';
import { clearIcalToken, icalToken, rotateIcalToken } from '$lib/server/ical';

export const load = ({ locals }) => ({
	tokens: all<{ id: string; name: string; created_at: string; last_used_at: string | null }>(
		'SELECT id, name, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC', locals.user!.id
	),
	ical: icalToken(locals.user!.id),
	stats: get<Record<string, number>>(
		`SELECT (SELECT count(*) FROM recipes) AS recipes, (SELECT count(*) FROM recipes WHERE image IS NOT NULL) AS photos,
		 (SELECT count(*) FROM journal WHERE kind = 'made') AS cooked, (SELECT count(*) FROM meal_plan WHERE household_id = ?) AS planned`,
		locals.user!.householdId
	)
});

export const actions = {
	profile: async ({ request, locals }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		if (!name || !email.includes('@')) return fail(400, { profileError: translate(locals.locale, 'Name and a valid email, please.') });
		if (get('SELECT 1 FROM users WHERE email = ? AND id != ?', email, locals.user!.id)) return fail(400, { profileError: translate(locals.locale, 'Someone already uses that email.') });
		const username = String(f.get('username') ?? '').trim();
		if (!username) return fail(400, { profileError: translate(locals.locale, 'Choose a user name.') });
		const bad = usernameProblem(username, locals.locale, locals.user!.id);
		if (bad) return fail(400, { profileError: bad });
		run('UPDATE users SET name = ?, email = ?, username = ? WHERE id = ?', name, email, username, locals.user!.id);
		return { profileSaved: true };
	},
	language: async ({ request, locals }) => {
		const l = String((await request.formData()).get('locale') ?? '');
		run('UPDATE users SET locale = ? WHERE id = ?', isLocale(l) ? l : null, locals.user!.id);
		return { languageSaved: true };
	},
	password: async ({ request, locals, cookies }) => {
		const f = await request.formData();
		const u = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', locals.user!.id)!;
		if (!verifyPassword(String(f.get('current') ?? ''), u.password_hash)) return fail(400, { pwError: translate(locals.locale, 'Current password is wrong.') });
		const next = String(f.get('next') ?? '');
		if (next.length < 8) return fail(400, { pwError: translate(locals.locale, 'Use at least 8 characters.') });
		run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), locals.user!.id);
		endOtherSessions(cookies, locals.user!.id);
		return { pwSaved: true };
	},
	token: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '').trim();
		return { newToken: createApiToken(locals.user!.id, name || translate(locals.locale, 'API token')) };
	},
	revoke: async ({ request, locals }) => {
		run('DELETE FROM api_tokens WHERE id = ? AND user_id = ?', String((await request.formData()).get('id')), locals.user!.id);
	},
	ical: async ({ locals }) => {
		rotateIcalToken(locals.user!.id);
	},
	icalOff: async ({ locals }) => {
		clearIcalToken(locals.user!.id);
	}
};
