import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { all, get, run, tx } from '$lib/server/db';
import { mailReady, trySend } from '$lib/server/mail';
import { householdPreferences, setHouseholdPreferences, siteSettings } from '$lib/server/settings';
import { RECIPE_SWITCHES } from '$lib/types';
import { createInvite, createReset, createUser, usernameProblem } from '$lib/server/auth';

export const load = () => ({
	mail: mailReady(),
	preferences: Object.fromEntries(all<{ id: string }>('SELECT id FROM households').map((h) => [h.id, householdPreferences(h.id)])),
	members: all<{ id: string; name: string; email: string; username: string | null; is_admin: number; created_at: string; household_id: string; auth_provider: string | null }>(
		'SELECT id, name, email, username, is_admin, created_at, household_id, auth_provider FROM users ORDER BY created_at'
	),
	invites: all<{ token: string; is_admin: number; uses_left: number; expires_at: number; household_id: string }>(
		'SELECT token, is_admin, uses_left, expires_at, household_id FROM invites WHERE expires_at > ? AND uses_left > 0 ORDER BY expires_at DESC', Date.now()
	),
	households: all<{ id: string; name: string; members: number; meals: number; lists: number }>(
		`SELECT h.id, h.name, (SELECT count(*) FROM users WHERE household_id = h.id) AS members, (SELECT count(*) FROM meal_plan WHERE household_id = h.id) AS meals,
		 (SELECT count(*) FROM shopping_lists WHERE household_id = h.id) AS lists FROM households h ORDER BY h.created_at`
	)
});

const household = (f: FormData) => {
	const h = String(f.get('household') || 'home');
	return get('SELECT 1 FROM households WHERE id = ?', h) ? h : 'home';
};

const admins = () => get<{ n: number }>('SELECT count(*) AS n FROM users WHERE is_admin = 1')!.n;

export const actions = {
	add: async ({ request, locals }) => {
		const f = await request.formData();
		const email = String(f.get('email') ?? '').trim();
		const name = String(f.get('name') ?? '').trim() || email.split('@')[0];
		if (!email.includes('@')) return fail(400, { memberError: translate(locals.locale, 'Add an email.') });
		if (get('SELECT 1 FROM users WHERE email = ?', email)) return fail(400, { memberError: translate(locals.locale, 'That person already has an account.') });
		const username = String(f.get('username') ?? '').trim();
		const bad = usernameProblem(username, locals.locale);
		if (bad) return fail(400, { memberError: bad });
		const temp = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
		createUser(email, name, temp, f.get('admin') === 'on', household(f), undefined, username);
		return { added: { email, temp } };
	},
	invite: async ({ request, locals, url }) => {
		const f = await request.formData();
		const uses = Math.min(50, Math.max(1, Number(f.get('uses')) || 1));
		const to = String(f.get('to') ?? '').trim();
		const inviteToken = createInvite(locals.user!.id, f.get('admin') === 'on', uses, 7, household(f));
		if (!to) return { inviteToken };
		const site = siteSettings().name;
		const problem = await trySend({
			to,
			subject: translate(locals.locale, '{name} invited you to {site}', { name: locals.user!.name, site }),
			text: translate(locals.locale, '{name} invited you to their recipe box on {site}.\n\nPick a name and password here (the link works for a week):\n\n{link}\n', { name: locals.user!.name, site, link: `${url.origin}/register/${inviteToken}` })
		});
		return { inviteToken, invitedTo: problem ? undefined : to, mailError: problem ?? undefined };
	},
	revokeInvite: async ({ request }) => {
		run('DELETE FROM invites WHERE token = ?', String((await request.formData()).get('token')));
	},
	reset: async ({ request, url, locals }) => {
		const f = await request.formData();
		const id = String(f.get('id'));
		const u = get<{ name: string; email: string }>('SELECT name, email FROM users WHERE id = ?', id);
		if (!u) return fail(404);
		const resetToken = createReset(id);
		if (f.get('email') !== '1') return { resetFor: u.name, resetToken };
		const site = siteSettings().name;
		const problem = await trySend({
			to: u.email,
			subject: translate(locals.locale, 'Reset your {site} password', { site }),
			text: translate(locals.locale, 'Hi {name},\n\nAn admin made you a link to choose a new {site} password. It works once, for 48 hours:\n\n{link}\n', { name: u.name, site, link: `${url.origin}/reset/${resetToken}` })
		});
		return { resetFor: u.name, resetToken, resetMailed: problem ? undefined : u.email, mailError: problem ?? undefined };
	},
	role: async ({ request, locals }) => {
		const f = await request.formData();
		const id = String(f.get('id'));
		const admin = f.get('admin') === '1';
		if (!admin && id === locals.user!.id && admins() <= 1) return fail(400, { memberError: translate(locals.locale, 'Someone has to stay an admin.') });
		run('UPDATE users SET is_admin = ? WHERE id = ?', admin, id);
	},
	moveMember: async ({ request }) => {
		const f = await request.formData();
		run('UPDATE users SET household_id = ? WHERE id = ?', household(f), String(f.get('id')));
	},
	preferences: async ({ request }) => {
		const f = await request.formData();
		const id = household(f);
		setHouseholdPreferences(id, {
			recipeDefaults: Object.fromEntries(RECIPE_SWITCHES.map((k) => [k, f.get(k) === 'on'])) as Record<(typeof RECIPE_SWITCHES)[number], boolean>,
			lockOtherHouseholds: f.get('lockOtherHouseholds') === 'on'
		});
		return { preferencesSaved: id };
	},
	addHousehold: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400, { householdError: translate(locals.locale, 'Name the household.') });
		run('INSERT INTO households (id, name) VALUES (?, ?)', crypto.randomUUID(), name.slice(0, 60));
	},
	renameHousehold: async ({ request }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		if (name) run('UPDATE households SET name = ? WHERE id = ?', name.slice(0, 60), String(f.get('id')));
	},
	deleteHousehold: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		if (id === 'home') return fail(400, { householdError: translate(locals.locale, 'The first household can’t be deleted.') });
		if (get('SELECT 1 FROM users WHERE household_id = ?', id)) return fail(400, { householdError: translate(locals.locale, 'Move its members to another household first.') });
		tx(() => {
			run('DELETE FROM settings WHERE key IN (?, ?)', `household:${id}`, `tools:${id}`);
			for (const t of ['meal_plan', 'pantry_items', 'meal_rules', 'webhooks', 'invites']) run(`DELETE FROM ${t} WHERE household_id = ?`, id);
			run('DELETE FROM shopping_lists WHERE household_id = ?', id);
			run('DELETE FROM households WHERE id = ?', id);
		});
	},
	remove: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		if (id === locals.user!.id) return fail(400, { memberError: translate(locals.locale, 'You can’t remove yourself.') });
		run('DELETE FROM users WHERE id = ?', id);
	}
};
