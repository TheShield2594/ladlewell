import { all, run } from '$lib/server/db';
import { cleanOrphans, cleanTerms, report, vacuum } from '$lib/server/maintenance';

export const load = () => ({
	report: report(),
	imports: all<{ id: string; source: string; status: string; summary: string | null; created_at: string }>('SELECT id, source, status, summary, created_at FROM imports ORDER BY created_at DESC LIMIT 15')
});

export const actions = {
	orphans: async () => ({ done: `Removed ${cleanOrphans()} unused file(s).` }),
	terms: async () => ({ done: `Removed ${cleanTerms()} unused tag(s), categories and tools.` }),
	vacuum: async () => {
		vacuum();
		return { done: 'Database compacted.' };
	},
	sessions: async ({ cookies }) => {
		run('DELETE FROM sessions WHERE id != ?', cookies.get('ladlewell_session') ?? '');
		return { done: 'Everyone else was signed out.' };
	}
};
