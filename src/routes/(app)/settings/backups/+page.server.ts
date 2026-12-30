import { currentUser } from '$lib/server/auth';
import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { requireAdmin } from '$lib/server/guards';
import { cancelRestore, createBackup, deleteBackup, forgetFailedRestore, listBackups, restorePending, stageRestore } from '$lib/server/backups';
import { jobFailure } from '$lib/server/jobs';
import { setSetting, siteSettings } from '$lib/server/settings';

export const load = ({ locals }) => {
	requireAdmin(locals);
	return { backups: listBackups(), site: siteSettings(), pending: restorePending(), failed: { backup: jobFailure('backup'), restore: jobFailure('restore') } };
};

export const actions = {
	now: async ({ locals }) => {
		try {
			return { made: await createBackup() };
		} catch (e) {
			console.error('[backup]', e);
			return fail(500, { backupError: translate(locals.locale, 'The backup couldn’t be made: {message}', { message: (e as Error).message }) });
		}
	},
	schedule: async ({ request }) => {
		const f = await request.formData();
		setSetting('backupEveryHours', Math.max(0, Math.min(24 * 30, Number(f.get('every')) || 0)));
		setSetting('backupKeep', Math.max(1, Math.min(100, Number(f.get('keep')) || 7)));
		return { scheduled: true };
	},
	remove: async ({ request }) => {
		deleteBackup(String((await request.formData()).get('name')));
	},
	// Without JavaScript; the page otherwise sends the file to ./restore, which takes one of any size.
	restore: async ({ request, locals, cookies }) => {
		const file = (await request.formData()).get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { restoreError: translate(locals.locale, 'Choose a backup zip.') });
		const err = await stageRestore(file.stream(), locals.user!.id, () => !!currentUser(request, cookies)?.isAdmin);
		if (err) return fail(400, { restoreError: err });
		return { staged: true };
	},
	cancelRestore: async () => {
		cancelRestore();
		return { staged: false };
	},
	forgetRestore: async () => {
		await forgetFailedRestore();
	},
	restart: async () => {
		// With Docker's restart policy the container comes straight back and applies the staged restore.
		setTimeout(() => process.exit(0), 300);
		return { restarting: true };
	}
};
