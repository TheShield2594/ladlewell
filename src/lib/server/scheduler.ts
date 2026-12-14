import { get, run } from './db';
import { createBackup, lastBackupAt } from './backups';
import { runDailyHooks } from './webhooks';
import { siteSettings } from './settings';
import { purgeExpiredTrash } from './recipes';

/** One timer for the whole server: daily webhooks, scheduled backups and housekeeping. */
export function startScheduler() {
	const g = globalThis as unknown as { __ladlewellTimer?: ReturnType<typeof setInterval> };
	if (g.__ladlewellTimer || process.env.LADLEWELL_NO_SCHEDULER) return;
	const tick = async () => {
		try {
			await runDailyHooks();
			const every = siteSettings().backupEveryHours;
			const inUse = !!get('SELECT 1 FROM users LIMIT 1'); // nothing to keep on a fresh install
			if (inUse && every > 0 && Date.now() - lastBackupAt() > every * 3600_000) createBackup();
			run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
			run('DELETE FROM invites WHERE expires_at < ? OR uses_left <= 0', Date.now());
			run('DELETE FROM password_resets WHERE expires_at < ?', Date.now());
			purgeExpiredTrash();
		} catch (e) {
			console.error('[scheduler]', e);
		}
	};
	g.__ladlewellTimer = setInterval(tick, 60_000);
	g.__ladlewellTimer.unref?.();
	setTimeout(tick, 15_000).unref?.();
}
