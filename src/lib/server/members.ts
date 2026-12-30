import { all, get, run } from './db';
import { INVITER_MAY } from './accounts';
import { removeAvatar } from './avatars';
import { dropRestoreOf } from './backups';
import { canEditPermissions, permissionsOf, type SignedInUser } from './auth';

/**
 * Managing the people on this server. Admins see every household; anyone else
 * with invite or household rights sees only their own.
 */
export type Viewer = Pick<SignedInUser, 'isAdmin' | 'householdId'>;

/** The WHERE clause and parameter that keep a query to what `viewer` may see. */
const scoped = (viewer: Viewer, column: string) => (viewer.isAdmin ? { where: '', params: [] as string[] } : { where: `${column} = ?`, params: [viewer.householdId] });

type MemberRow = {
	id: string; name: string; email: string; username: string | null; avatar: string | null; is_admin: number; created_at: string; household_id: string;
	auth_provider: string | null; can_invite: number; can_manage: number; can_organize: number; can_manage_household: number; locked_until: number | null; two_factor: number;
};

/** The people `actor` can see, oldest account first, with whether `actor` may change their permissions. */
export function memberList(actor: SignedInUser, now = Date.now()) {
	const s = scoped(actor, 'household_id');
	return all<MemberRow>(
		`SELECT id, name, email, username, avatar, is_admin, created_at, household_id, auth_provider, can_invite, can_manage, can_organize, can_manage_household,
		 CASE WHEN locked_until > ? THEN locked_until END AS locked_until, totp_secret IS NOT NULL AS two_factor FROM users ${s.where && `WHERE ${s.where}`} ORDER BY created_at`, now, ...s.params
	).map(({ can_invite, can_manage, can_organize, can_manage_household, ...m }) => ({
		...m,
		can: permissionsOf({ is_admin: m.is_admin, can_invite, can_manage, can_organize, can_manage_household }),
		editable: canEditPermissions(actor, m)
	}));
}
export type Member = ReturnType<typeof memberList>[number];

/** One person, as much as permission checks and messages to them need. */
export const findMember = (id: string) =>
	get<{ id: string; name: string; email: string; is_admin: number; household_id: string }>('SELECT id, name, email, is_admin, household_id FROM users WHERE id = ?', id);

/** A password for an account an admin makes, to hand over and change: no look-alike characters. */
export const temporaryPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

/** Make someone an admin or not. Returns false, changing nothing, when that would leave no admin. */
export function setAdmin(id: string, admin: boolean): boolean {
	const target = findMember(id);
	if (!admin && target?.is_admin && get<{ n: number }>('SELECT count(*) AS n FROM users WHERE is_admin = 1')!.n <= 1) return false;
	run('UPDATE users SET is_admin = ? WHERE id = ?', admin, id);
	if (!admin) dropRestoreOf(id);
	return true;
}

/** Move someone to another household. Managing one household isn't managing the next. */
export function moveMember(id: string, householdId: string) {
	run('UPDATE users SET can_manage_household = (can_manage_household AND household_id = ?1), household_id = ?1 WHERE id = ?2', householdId, id);
}

/** Delete an account and its avatar. Their sessions, tokens and journal go by foreign key; what they made stays. */
export function removeMember(id: string) {
	removeAvatar(id);
	dropRestoreOf(id);
	run('DELETE FROM users WHERE id = ?', id);
}

export type OpenInvite = { token: string; is_admin: number; uses_left: number; expires_at: number; household_id: string };

/** Invites still usable that `viewer` may see: non-admins only their household's, and no admin invites. */
export function openInvites(viewer: Viewer, now = Date.now()) {
	const s = scoped(viewer, 'household_id');
	return all<OpenInvite>(
		`SELECT token, is_admin, uses_left, expires_at, household_id FROM invites AS i WHERE expires_at > ? AND uses_left > 0 AND ${INVITER_MAY} ${s.where && `AND ${s.where} AND is_admin = 0`} ORDER BY expires_at DESC`,
		now, ...s.params
	);
}

/** Withdraw an invite, if it is one `viewer` may see. */
export function revokeInvite(viewer: Viewer, token: string) {
	const s = scoped(viewer, 'household_id');
	run(`DELETE FROM invites WHERE token = ? ${s.where && `AND ${s.where} AND is_admin = 0`}`, token, ...s.params);
}
