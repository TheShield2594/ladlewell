import { run } from './db';
import { getSetting, setSetting } from './settings';

/** What the server does by itself. How each went last is kept with the settings when it failed. */
export const JOBS = ['backup', 'restore', 'webhooks', 'sessions', 'trash', 'history', 'ldap'] as const;
export type Job = (typeof JOBS)[number];
export interface JobFailure {
	at: string;
	message: string;
}

const key = (job: Job) => `failed.${job}`;

export const jobFailure = (job: Job) => getSetting<JobFailure | null>(key(job), null);

/** The jobs whose last run failed, for Settings → Maintenance. */
export const jobFailures = () => JOBS.flatMap((job) => { const f = jobFailure(job); return f ? [{ job, ...f }] : []; });

export function noteFailure(job: Job, e: unknown) {
	const message = e instanceof Error ? e.message : String(e);
	try {
		setSetting(key(job), { at: new Date().toISOString(), message } satisfies JobFailure);
	} catch {
		/* a full disk takes no notes either; the log has it */
	}
}

export function clearFailure(job: Job) {
	if (jobFailure(job)) run('DELETE FROM settings WHERE key = ?', `site:${key(job)}`);
}

/** Run one job by itself: when it fails, that's noted and the others still get their turn. */
export async function runJob(job: Job, work: () => unknown) {
	try {
		await work();
		clearFailure(job);
	} catch (e) {
		console.error(`[scheduler] ${job} failed:`, e);
		noteFailure(job, e);
	}
}
