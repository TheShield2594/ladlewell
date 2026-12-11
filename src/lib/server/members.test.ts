import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run } = await import('./db');
const auth = await import('./auth');
const households = await import('./households');
const members = await import('./members');

const away = households.addHousehold('  Away  ');
const admin = auth.createUser('admin@x.test', 'Admin', 'password123', true);
const cook = auth.createUser('cook@x.test', 'Cook', 'password123', false, away);
const signedIn = (id: string) => auth.userFromSession(auth.startSession(id, { set: () => {} } as never, false))!;

describe('people and households on the settings page', () => {
	it('lets an admin see everyone and a household manager only their household', () => {
		auth.setPermissions(cook, { manageHousehold: true });
		const me = signedIn(cook);
		expect(members.memberList(signedIn(admin)).map((m) => m.name)).toEqual(['Admin', 'Cook']);
		expect(members.memberList(me).map((m) => [m.name, m.editable])).toEqual([['Cook', true]]);
		expect(households.householdSummaries(me)).toEqual([{ id: away, name: 'Away', members: 1, meals: 0, lists: 0 }]);
		expect(households.householdSummaries(signedIn(admin)).map((h) => h.id)).toEqual(['home', away]);
	});

	it('keeps invites to the household that made them, and admin invites to admins', () => {
		const mine = auth.createInvite(cook, false, 1, 7, away);
		const theirs = auth.createInvite(admin, false, 1, 7, 'home');
		const adminInvite = auth.createInvite(admin, true, 1, 7, away);
		const me = signedIn(cook);
		expect(members.openInvites(me).map((i) => i.token)).toEqual([mine]);
		members.revokeInvite(me, theirs);
		members.revokeInvite(me, adminInvite);
		expect(members.openInvites(signedIn(admin))).toHaveLength(3);
		members.revokeInvite(me, mine);
		members.revokeInvite(signedIn(admin), adminInvite);
		expect(members.openInvites(signedIn(admin)).map((i) => i.token)).toEqual([theirs]);
	});

	it('never leaves the server without an admin', () => {
		expect(members.setAdmin(admin, false)).toBe(false);
		expect(members.setAdmin(cook, true)).toBe(true);
		expect(members.setAdmin(admin, false)).toBe(true);
		expect(members.setAdmin(cook, false)).toBe(false);
		members.setAdmin(admin, true);
	});

	it('only deletes empty households other than the first', () => {
		expect(households.deleteHousehold('home')).toBe('first');
		expect(households.deleteHousehold(away)).toBe('occupied');
		members.moveMember(cook, 'home');
		households.renameHousehold(away, '   ');
		expect(get<{ name: string }>('SELECT name FROM households WHERE id = ?', away)!.name).toBe('Away');
		expect(households.deleteHousehold(away)).toBe('deleted');
		expect(households.householdExists(away)).toBe(false);
	});

	it('removes an account but keeps what it made', () => {
		run("INSERT INTO recipes (id, slug, name, created_by) VALUES ('r1', 'soup', 'Soup', ?)", cook);
		members.removeMember(cook);
		expect(members.findMember(cook)).toBeUndefined();
		expect(get<{ created_by: string | null }>("SELECT created_by FROM recipes WHERE id = 'r1'")!.created_by).toBeNull();
	});
});
