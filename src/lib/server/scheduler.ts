import { get, run } from './db';
import { backupRunning, createBackup, lastBackupAt } from './backups';
import { noteFailure, runJob } from './jobs';
import { ldapConfig, recheckLdap } from './sso';
import { runDailyHooks } from './webhooks';
import { siteSettings } from './settings';
import { purgeExpiredTrash } from './recipes';
import { pruneVersions } from './recipe-history';

/** After a backup that failed (a full disk, say), the next try waits this long: each one writes everything again. */
const RETRY_AFTER = 3600_000;
let failedAt = 0;

/** Not a runJob: a minute without a backup due isn't a backup that worked. createBackup clears the failure when one does. */
async function backUpWhenDue() {
	try {
		const every = siteSettings().backupEveryHours;
		const inUse = !!get('SELECT 1 FROM users LIMIT 1'); // nothing to keep on a fresh install
		if (!inUse || every <= 0 || backupRunning() || Date.now() - failedAt < RETRY_AFTER) return;
		if (Date.now() - lastBackupAt() > every * 3600_000) await createBackup();
	} catch (e) {
		failedAt = Date.now();
		console.error('[scheduler] the backup failed; trying again in an hour:', e);
		noteFailure('backup', e);
	}
}

let ldapCheckedAt = 0;
async function recheckDirectory() {
	const c = ldapConfig();
	if (!c || Date.now() - ldapCheckedAt < 3600_000) return;
	ldapCheckedAt = Date.now();
	await recheckLdap(c);
}

/** Everything that may be due, each by itself so one that fails doesn't stop the rest. */
export async function runDueJobs() {
	await runJob('webhooks', () => runDailyHooks());
	await runJob('sessions', () => {
		run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
		run('DELETE FROM invites WHERE expires_at < ? OR uses_left <= 0', Date.now());
		run('DELETE FROM password_resets WHERE expires_at < ?', Date.now());
	});
	await runJob('trash', () => purgeExpiredTrash());
	await runJob('history', () => pruneVersions());
	await runJob('ldap', () => recheckDirectory());
	await backUpWhenDue();
}

/** One timer for the whole server: daily webhooks, scheduled backups and housekeeping. */
export function startScheduler() {
	const g = globalThis as unknown as { __ladlewellTimer?: ReturnType<typeof setInterval> };
	if (g.__ladlewellTimer || process.env.LADLEWELL_NO_SCHEDULER) return;
	g.__ladlewellTimer = setInterval(runDueJobs, 60_000);
	g.__ladlewellTimer.unref?.();
	setTimeout(runDueJobs, 15_000).unref?.();
}
