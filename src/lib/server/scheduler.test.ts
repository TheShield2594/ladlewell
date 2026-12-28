import { expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const webhooks = vi.hoisted(() => ({ runDailyHooks: vi.fn() }));
vi.mock('./webhooks', async (real) => ({ ...(await real<object>()), ...webhooks }));
const { db, get, run } = await import('./db');
const auth = await import('./auth');
const { runDueJobs } = await import('./scheduler');
const { createBackup, listBackups } = await import('./backups');
const { jobFailures } = await import('./jobs');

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
