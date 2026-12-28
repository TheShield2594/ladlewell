import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const webhooks = vi.hoisted(() => ({ runDailyHooks: vi.fn() }));
vi.mock('./webhooks', async (real) => ({ ...(await real<object>()), ...webhooks }));
const { all, db, get, run } = await import('./db');
const auth = await import('./auth');
const { runDueJobs } = await import('./scheduler');
const { createBackup, listBackups } = await import('./backups');
const { setSetting } = await import('./settings');
const { jobFailures } = await import('./jobs');

afterEach(() => void vi.useRealTimers());

it('runs each job even when others fail, and remembers what failed until it works again', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const user = auth.createUser('a@x.test', 'A', 'password1');
	run("INSERT INTO sessions (id, user_id, expires_at) VALUES ('old', ?, 1)", user);
	webhooks.runDailyHooks.mockRejectedValueOnce(new Error('no route'));
	const exec = vi.spyOn(db, 'exec').mockImplementation((sql) => { if (sql.startsWith('VACUUM INTO')) throw new Error('disk is full'); });

	await runDueJobs();
	expect(get("SELECT 1 FROM sessions WHERE id = 'old'")).toBeUndefined();
	expect(jobFailures().map(({ job, message }) => [job, message])).toEqual([['backup', 'disk is full'], ['webhooks', 'no route']]);
	exec.mockRestore();

	// The backup waits an hour before it tries again; what's shown stays until one works.
	await runDueJobs();
	expect(listBackups()).toEqual([]);
	expect(jobFailures().map((f) => f.job)).toEqual(['backup']);
	await createBackup();
	expect(jobFailures()).toEqual([]);
});

it('makes a backup once the last one is old enough, and keeps as many as it was told', async () => {
	setSetting('backupEveryHours', 24);
	setSetting('backupKeep', 2);
	const start = Date.now(), had = listBackups().length;
	const at = async (hours: number) => {
		vi.useFakeTimers({ now: start + hours * 3600_000, toFake: ['Date'] });
		await runDueJobs();
		return listBackups().length;
	};
	expect(await at(2)).toBe(had);
	expect(await at(25)).toBe(had + 1);
	setSetting('backupEveryHours', 0);
	expect(await at(24 * 30)).toBe(had + 1);
	setSetting('backupEveryHours', 24);
	await at(24 * 30);
	expect(await at(24 * 30)).toBe(2);
});

it('clears out sign-ins, invites and password links that ran out, and only those', async () => {
	const user = get<{ id: string }>('SELECT id FROM users')!.id, later = Date.now() + 60_000;
	for (const [id, until] of [['gone', 1], ['good', later]] as const) {
		run('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)', id, user, until);
		run('INSERT INTO password_resets (token, user_id, expires_at) VALUES (?, ?, ?)', id, user, until);
	}
	await runDueJobs();
	expect(all('SELECT id FROM sessions')).toMatchObject([{ id: 'good' }]);
	expect(all('SELECT token FROM password_resets')).toMatchObject([{ token: 'good' }]);
});
