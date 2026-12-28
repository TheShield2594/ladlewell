import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { requireAdmin } from '$lib/server/guards';
import { createBackup, deleteBackup, listBackups, restorePending, stageRestore } from '$lib/server/backups';
import { setSetting, siteSettings } from '$lib/server/settings';

export const load = ({ locals }) => {
	requireAdmin(locals);
	return { backups: listBackups(), site: siteSettings(), pending: restorePending() };
};

export const actions = {
	now: async () => ({ made: createBackup() }),
	schedule: async ({ request }) => {
		const f = await request.formData();
		setSetting('backupEveryHours', Math.max(0, Math.min(24 * 30, Number(f.get('every')) || 0)));
		setSetting('backupKeep', Math.max(1, Math.min(100, Number(f.get('keep')) || 7)));
		return { scheduled: true };
	},
	remove: async ({ request }) => {
		deleteBackup(String((await request.formData()).get('name')));
	},
	restore: async ({ request, locals }) => {
		const file = (await request.formData()).get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { restoreError: translate(locals.locale, 'Choose a backup zip.') });
		createBackup(); // safety net: today's state, in case the restore was a mistake
		const err = stageRestore(new Uint8Array(await file.arrayBuffer()));
		if (err) return fail(400, { restoreError: err });
		return { staged: true };
	},
	restart: async () => {
		// With Docker's restart policy the container comes straight back and applies the staged restore.
		setTimeout(() => process.exit(0), 300);
		return { restarting: true };
	}
};
