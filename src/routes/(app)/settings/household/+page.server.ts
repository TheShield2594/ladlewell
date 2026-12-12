import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { refused } from '$lib/server/guards';
import { mailReady, trySend } from '$lib/server/mail';
import { siteSettings } from '$lib/server/settings';
import {
	addHousehold, allHouseholds, deleteHousehold, householdExists, householdPreferences, householdSummaries, renameHousehold, setHouseholdPreferences
} from '$lib/server/households';
import { emailTaken } from '$lib/server/accounts';
import { findMember, memberList, moveMember, openInvites, removeMember, revokeInvite, setAdmin, temporaryPassword } from '$lib/server/members';
import { RECIPE_SWITCHES } from '$lib/types';
import { recipeIdsOf, removeRecipe } from '$lib/server/recipes';
import { canEditPermissions, createInvite, createReset, createUser, permissionsOf, PERMISSIONS, setPermissions, unlockUser, usernameProblem } from '$lib/server/auth';

export const load = ({ locals }) => {
	const me = locals.user!;
	return {
		mail: mailReady(),
		admin: me.isAdmin,
		preferences: me.can.manageHousehold
			? Object.fromEntries((me.isAdmin ? allHouseholds().map((h) => h.id) : [me.householdId]).map((id) => [id, householdPreferences(id)]))
			: {},
		members: memberList(me),
		invites: openInvites(me),
		households: householdSummaries(me)
	};
};

/** Refuse an action someone without the right may still post by hand. */
const refuse = (locals: App.Locals) => refused(locals, 'memberError');

/** The household a form names, or the first one if it names none that exists. */
const household = (f: FormData) => {
	const h = String(f.get('household') || 'home');
	return householdExists(h) ? h : 'home';
};

export const actions = {
	add: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await request.formData();
		const email = String(f.get('email') ?? '').trim();
		const name = String(f.get('name') ?? '').trim() || email.split('@')[0];
		if (!email.includes('@')) return fail(400, { memberError: translate(locals.locale, 'Add an email.') });
		if (emailTaken(email)) return fail(400, { memberError: translate(locals.locale, 'That person already has an account.') });
		const username = String(f.get('username') ?? '').trim();
		const bad = usernameProblem(username, locals.locale);
		if (bad) return fail(400, { memberError: bad });
		const temp = temporaryPassword();
		createUser(email, name, temp, f.get('admin') === 'on', household(f), undefined, username);
		return { added: { email, temp } };
	},
	invite: async ({ request, locals, url }) => {
		const me = locals.user!;
		if (!me.can.invite && !me.can.manageHousehold) return refuse(locals);
		const f = await request.formData();
		const uses = Math.min(50, Math.max(1, Number(f.get('uses')) || 1));
		const to = String(f.get('to') ?? '').trim();
		// Only admins make admin invites, or invites to another household.
		const inviteToken = createInvite(me.id, me.isAdmin && f.get('admin') === 'on', uses, 7, me.isAdmin ? household(f) : me.householdId);
		if (!to) return { inviteToken };
		const site = siteSettings().name;
		const problem = await trySend({
			to,
			subject: translate(locals.locale, '{name} invited you to {site}', { name: locals.user!.name, site }),
			text: translate(locals.locale, '{name} invited you to their recipe box on {site}.\n\nPick a name and password here (the link works for a week):\n\n{link}\n', { name: locals.user!.name, site, link: `${url.origin}/register/${inviteToken}` })
		});
		return { inviteToken, invitedTo: problem ? undefined : to, mailError: problem ?? undefined };
	},
	revokeInvite: async ({ request, locals }) => {
		const me = locals.user!;
		if (!me.can.invite && !me.can.manageHousehold) return refuse(locals);
		const token = String((await request.formData()).get('token'));
		revokeInvite(me, token);
	},
	permissions: async ({ request, locals }) => {
		const f = await request.formData();
		const target = findMember(String(f.get('id')));
		if (!target) return fail(404);
		if (!canEditPermissions(locals.user!, target)) return refuse(locals);
		setPermissions(target.id, Object.fromEntries(PERMISSIONS.map((k) => [k, f.get(k) === 'on'])));
		return { permissionsSaved: target.id };
	},
	unlock: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		const target = findMember(id);
		if (!target) return fail(404);
		if (!canEditPermissions(locals.user!, target)) return refuse(locals);
		unlockUser(id);
		return { unlocked: id };
	},
	reset: async ({ request, url, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await request.formData();
		const id = String(f.get('id'));
		const u = findMember(id);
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
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await request.formData();
		if (!setAdmin(String(f.get('id')), f.get('admin') === '1')) return fail(400, { memberError: translate(locals.locale, 'Someone has to stay an admin.') });
	},
	moveMember: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await request.formData();
		moveMember(String(f.get('id')), household(f));
	},
	preferences: async ({ request, locals }) => {
		const me = locals.user!;
		if (!me.can.manageHousehold) return refuse(locals);
		const f = await request.formData();
		const id = me.isAdmin ? household(f) : me.householdId;
		setHouseholdPreferences(id, {
			recipeDefaults: Object.fromEntries(RECIPE_SWITCHES.map((k) => [k, f.get(k) === 'on'])) as Record<(typeof RECIPE_SWITCHES)[number], boolean>,
			lockOtherHouseholds: f.get('lockOtherHouseholds') === 'on',
			// Who shares the recipe library is the site's business: only admins change it.
			separateLibrary: me.isAdmin ? f.get('separateLibrary') === 'on' : householdPreferences(id).separateLibrary
		});
		return { preferencesSaved: id };
	},
	addHousehold: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400, { householdError: translate(locals.locale, 'Name the household.') });
		addHousehold(name);
	},
	renameHousehold: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await request.formData();
		renameHousehold(String(f.get('id')), String(f.get('name') ?? ''));
	},
	deleteHousehold: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const id = String((await request.formData()).get('id'));
		const ownRecipes = householdPreferences(id).separateLibrary ? recipeIdsOf(id) : [];
		const result = deleteHousehold(id);
		// A separate library goes with its household rather than spilling into everyone's.
		if (result === 'deleted') for (const r of ownRecipes) removeRecipe(r);
		if (result === 'first') return fail(400, { householdError: translate(locals.locale, 'The first household can’t be deleted.') });
		if (result === 'occupied') return fail(400, { householdError: translate(locals.locale, 'Move its members to another household first.') });
	},
	remove: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const id = String((await request.formData()).get('id'));
		if (id === locals.user!.id) return fail(400, { memberError: translate(locals.locale, 'You can’t remove yourself.') });
		removeMember(id);
	}
};
