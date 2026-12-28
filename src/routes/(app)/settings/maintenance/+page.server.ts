import { translate } from '$lib/i18n/core';
import { requireAdmin } from '$lib/server/guards';
import { recentImports } from '$lib/server/importers';
import { endOtherSessions } from '$lib/server/auth';
import { jobFailures } from '$lib/server/jobs';
import { cleanOrphans, cleanTerms, report, vacuum } from '$lib/server/maintenance';

export const load = ({ locals }) => {
	requireAdmin(locals);
	return { report: report(), imports: recentImports(15), failures: jobFailures() };
};

export const actions = {
	orphans: async ({ locals }) => ({ done: translate(locals.locale, 'Removed {n} unused file(s).', { n: cleanOrphans() }) }),
	terms: async ({ locals }) => ({ done: translate(locals.locale, 'Removed {n} unused tag(s), categories and tools.', { n: cleanTerms() }) }),
	vacuum: async ({ locals }) => {
		vacuum();
		return { done: translate(locals.locale, 'Database compacted.') };
	},
	sessions: async ({ cookies, locals }) => {
		endOtherSessions(cookies);
		return { done: translate(locals.locale, 'Everyone else was signed out.') };
	}
};
