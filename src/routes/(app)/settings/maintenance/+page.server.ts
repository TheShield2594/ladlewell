import { translate } from '$lib/i18n/core';
import { all, run } from '$lib/server/db';
import { cleanOrphans, cleanTerms, report, vacuum } from '$lib/server/maintenance';

export const load = () => ({
	report: report(),
	imports: all<{ id: string; source: string; status: string; summary: string | null; created_at: string }>('SELECT id, source, status, summary, created_at FROM imports ORDER BY created_at DESC LIMIT 15')
});

export const actions = {
	orphans: async ({ locals }) => ({ done: translate(locals.locale, 'Removed {n} unused file(s).', { n: cleanOrphans() }) }),
	terms: async ({ locals }) => ({ done: translate(locals.locale, 'Removed {n} unused tag(s), categories and tools.', { n: cleanTerms() }) }),
	vacuum: async ({ locals }) => {
		vacuum();
		return { done: translate(locals.locale, 'Database compacted.') };
	},
	sessions: async ({ cookies, locals }) => {
		run('DELETE FROM sessions WHERE id != ?', cookies.get('ladlewell_session') ?? '');
		return { done: translate(locals.locale, 'Everyone else was signed out.') };
	}
};
