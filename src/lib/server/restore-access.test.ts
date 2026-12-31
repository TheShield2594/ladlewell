import { beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'ladlewell.db');

/** The server's modules as a start of the server loads them, which is when a restore is applied. */
async function start() {
	const g = globalThis as { __ladlewellDb?: { close: () => void } };
	g.__ladlewellDb?.close();
	delete g.__ladlewellDb;
	vi.resetModules();
	return {
		...(await import('./db')), auth: await import('./auth'), backups: await import('./backups'), members: await import('./members'),
		page: await import('../../routes/(app)/settings/backups/+page.server')
	};
}
type Server = Awaited<ReturnType<typeof start>>;
const count = (s: Server, table: string) => s.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)!.n;
const upload = (s: Server, name: string, by: string | null = null) => s.backups.stageRestore(new Blob([readFileSync(join(s.backups.BACKUP_DIR, name))]).stream(), by);
const ACCESS = ['sessions', 'api_tokens', 'invites', 'password_resets', 'known_devices', 'signin_challenges'];

let s: Server;
let boss: string;
let token: string;
let session: string;
let backup: string;
beforeEach(async () => {
	s = await start();
	s.backups.cancelRestore();
	s.run('DELETE FROM users');
	boss = s.auth.createUser('boss@x.test', 'Boss', 'password1', true);
	const ann = s.auth.createUser('ann@x.test', 'Ann', 'password1');
	token = s.auth.createApiToken(boss, 'script');
	session = s.auth.startSession(boss, { set: () => {} } as never, false);
	s.auth.createInvite(boss, true);
	s.auth.createReset(ann);
	s.run("INSERT INTO known_devices (id, user_id, used_at) VALUES ('d', ?, 1)", ann);
	s.run("INSERT INTO signin_challenges (token, user_id, expires_at) VALUES ('c', ?, 9e15)", ann);
	backup = await s.backups.createBackup();
	s.run("INSERT INTO settings (key, value) VALUES ('site:marker', '\"later\"') ON CONFLICT DO NOTHING");
});
const marked = () => !!s.get("SELECT 1 FROM settings WHERE key = 'site:marker'");

it('a restore brings back people, but no way in from back then', async () => {
	expect(ACCESS.map((t) => count(s, t))).toEqual(ACCESS.map(() => 1));
	s.run('DELETE FROM api_tokens');
	s.run('DELETE FROM sessions');
	expect(await upload(s, backup, boss)).toBeNull();
	s = await start();
	expect(marked()).toBe(false);
	expect(count(s, 'users')).toBe(2);
	expect(ACCESS.map((t) => count(s, t))).toEqual(ACCESS.map(() => 0));
	expect([s.auth.userFromToken(token), s.auth.userFromSession(session)]).toEqual([null, null]);
});

it('a restore can be called off before the next start', async () => {
	expect(await upload(s, backup, boss)).toBeNull();
	expect(s.backups.restorePending()).toBe(true);
	expect(await s.page.actions.cancelRestore()).toEqual({ staged: false });
	expect(s.backups.restorePending()).toBe(false);
	s = await start();
	expect(marked()).toBe(true);
	expect(s.auth.userFromToken(token)?.id).toBe(boss);
});

it('a restore goes with the admin who staged it, and isn’t taken from someone who no longer is one', async () => {
	expect(await upload(s, backup, boss)).toBeNull();
	s.backups.dropRestoreOf('someone-else');
	expect(s.backups.restorePending()).toBe(true);
	s.backups.dropRestoreOf(boss);
	expect(s.backups.restorePending()).toBe(false);
	const body = new Blob([readFileSync(join(s.backups.BACKUP_DIR, backup))]).stream();
	expect(await s.backups.stageRestore(body, boss, () => false)).toBe('Only admins can change this.');
	expect(s.backups.restorePending()).toBe(false);
});
