import { invalidate as invalidateFoods } from '$lib/server/foods';
import { limiter } from '$lib/server/limiter';
import { mayHavePassword } from '$lib/server/sign-in-ways';
import { isEmail } from '$lib/email';
import { fail } from '@sveltejs/kit';
import { localT } from '$lib/i18n/core';
import { form, type Fields } from '$lib/server/form';
import { refused } from '$lib/server/guards';
import { mailReady, trySend } from '$lib/server/mail';
import { siteSettings } from '$lib/server/settings';
import {
	addHousehold, allHouseholds, deleteHousehold, householdExists, householdPreferences, householdSummaries, isWeekday, renameHousehold, setHouseholdPreferences
} from '$lib/server/households';
import { emailTaken } from '$lib/server/accounts';
import { findMember, memberList, moveMember, openInvites, removeMember, revokeInvite, setAdmin, temporaryPassword } from '$lib/server/members';
import { RECIPE_SWITCHES } from '$lib/types';
import { purgeRecipe, recipeIdsOf } from '$lib/server/recipes';
import { disableTwoFactor } from '$lib/server/two-factor';
import { canEditPermissions, createInvite, createReset, createUser, grantable, PERMISSIONS, setPermissions, unlockNames, unlockUser, usernameProblem, type Permissions } from '$lib/server/auth';

/** Emailed invites: enough for a big family, not for a mailing list. */
const inviteMails = limiter(20, 60);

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
const household = (f: Fields) => {
	const h = f.text('household') || 'home';
	return householdExists(h) ? h : 'home';
};

export const actions = {
	add: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await form(request);
		const t = localT(locals);
		const email = f.trimmed('email');
		const name = f.trimmed('name') || email.split('@')[0];
		if (!isEmail(email)) return fail(400, { memberError: t('Add an email.') });
		if (emailTaken(email)) return fail(400, { memberError: t('That person already has an account.') });
		const username = f.trimmed('username');
		const bad = usernameProblem(username, locals.locale);
		if (bad) return fail(400, { memberError: bad });
		const temp = temporaryPassword();
		createUser(email, name, temp, f.on('admin'), household(f), undefined, username);
		return { added: { email, temp } };
	},
	invite: async ({ request, locals, url }) => {
		const me = locals.user!;
		if (!me.can.invite && !me.can.manageHousehold) return refuse(locals);
		const f = await form(request);
		const t = localT(locals);
		const uses = Math.min(50, Math.max(1, f.num('uses') || 1));
		const to = f.trimmed('to');
		// Only admins make admin invites, or invites to another household.
		const inviteToken = createInvite(me.id, me.isAdmin && f.on('admin'), uses, 7, me.isAdmin ? household(f) : me.householdId);
		if (!to) return { inviteToken };
		if (!inviteMails.take(me.id)) return { inviteToken, mailError: t('Too many tries. Try again later.') };
		const site = siteSettings().name;
		const name = me.name.slice(0, 60);
		const problem = await trySend({
			to,
			subject: t('{name} invited you to {site}', { name, site }),
			text: t('{name} invited you to their recipe box on {site}.\n\nPick a name and password here (the link works for a week):\n\n{link}\n', { name, site, link: `${url.origin}/register/${inviteToken}` })
		});
		return { inviteToken, invitedTo: problem ? undefined : to, mailError: problem ?? undefined };
	},
	revokeInvite: async ({ request, locals }) => {
		const me = locals.user!;
		if (!me.can.invite && !me.can.manageHousehold) return refuse(locals);
		revokeInvite(me, (await form(request)).text('token'));
	},
	permissions: async ({ request, locals }) => {
		const f = await form(request);
		const target = findMember(f.text('id'));
		if (!target) return fail(404);
		if (!canEditPermissions(locals.user!, target)) return refuse(locals);
		setPermissions(target.id, grantable(locals.user!, Object.fromEntries(PERMISSIONS.map((k) => [k, f.on(k)])) as Permissions));
		return { permissionsSaved: target.id };
	},
	unlock: async ({ request, locals }) => {
		const id = (await form(request)).text('id');
		const target = findMember(id);
		if (!target) return fail(404);
		if (!canEditPermissions(locals.user!, target)) return refuse(locals);
		unlockUser(id);
		unlockNames(id);
		return { unlocked: id };
	},
	// For someone who lost both their phone and their recovery codes. Admins only: it leaves just the password.
	twoFactorOff: async ({ request, locals }) => {
		const id = (await form(request)).text('id');
		const target = findMember(id);
		if (!target) return fail(404);
		if (!locals.user!.isAdmin || id === locals.user!.id) return refuse(locals);
		disableTwoFactor(id);
		return { twoFactorOff: id };
	},
	reset: async ({ request, url, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await form(request);
		const t = localT(locals);
		const id = f.text('id');
		const u = findMember(id);
		if (!u) return fail(404);
		if (!mayHavePassword(id)) return fail(400, { memberError: t('This person signs in another way, so there’s no password to reset.') });
		const resetToken = createReset(id, 48, locals.user!.id);
		if (f.text('email') !== '1') return { resetFor: u.name, resetToken };
		const site = siteSettings().name;
		const problem = await trySend({
			to: u.email,
			subject: t('Reset your {site} password', { site }),
			text: t('Hi {name},\n\nAn admin made you a link to choose a new {site} password. It works once, for 48 hours:\n\n{link}\n', { name: u.name, site, link: `${url.origin}/reset/${resetToken}` })
		});
		return { resetFor: u.name, resetToken, resetMailed: problem ? undefined : u.email, mailError: problem ?? undefined };
	},
	role: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await form(request);
		const t = localT(locals);
		if (!setAdmin(f.text('id'), f.text('admin') === '1')) return fail(400, { memberError: t('Someone has to stay an admin.') });
	},
	moveMember: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await form(request);
		moveMember(f.text('id'), household(f));
	},
	preferences: async ({ request, locals }) => {
		const me = locals.user!;
		if (!me.can.manageHousehold) return refuse(locals);
		const f = await form(request);
		const id = me.isAdmin ? household(f) : me.householdId;
		const separate = householdPreferences(id).separateLibrary;
		setHouseholdPreferences(id, {
			recipeDefaults: Object.fromEntries(RECIPE_SWITCHES.map((k) => [k, f.on(k)])) as Record<(typeof RECIPE_SWITCHES)[number], boolean>,
			lockOtherHouseholds: f.on('lockOtherHouseholds'),
			// Who shares the recipe library is the site's business: only admins change it.
			separateLibrary: me.isAdmin ? f.on('separateLibrary') : householdPreferences(id).separateLibrary,
			weekStart: f.get('weekStart') !== null && isWeekday(f.num('weekStart')) ? f.num('weekStart') : householdPreferences(id).weekStart
		});
		// What recipes say of others they use depends on who may see those.
		if (separate !== householdPreferences(id).separateLibrary) invalidateFoods();
		return { preferencesSaved: id };
	},
	addHousehold: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const t = localT(locals);
		const name = (await form(request)).trimmed('name');
		if (!name) return fail(400, { householdError: t('Name the household.') });
		addHousehold(name);
	},
	renameHousehold: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const f = await form(request);
		renameHousehold(f.text('id'), f.text('name'));
	},
	deleteHousehold: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const t = localT(locals);
		const id = (await form(request)).text('id');
		const ownRecipes = householdPreferences(id).separateLibrary ? recipeIdsOf(id) : [];
		const result = deleteHousehold(id);
		// A separate library goes with its household rather than spilling into everyone's.
		if (result === 'deleted') for (const r of ownRecipes) purgeRecipe(r);
		if (result === 'first') return fail(400, { householdError: t('The first household can’t be deleted.') });
		if (result === 'occupied') return fail(400, { householdError: t('Move its members to another household first.') });
	},
	remove: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return refuse(locals);
		const t = localT(locals);
		const id = (await form(request)).text('id');
		if (id === locals.user!.id) return fail(400, { memberError: t('You can’t remove yourself.') });
		removeMember(id);
	}
};
