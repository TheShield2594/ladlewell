import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { all, run, uid } from '$lib/server/db';
import { EVENTS, testHook } from '$lib/server/webhooks';
import { checkOutboundUrl } from '$lib/server/outbound';

export const load = () => ({
	hooks: all<{ id: string; name: string; url: string; events: string; daily_at: string | null; enabled: number; last_status: string | null; household_id: string }>('SELECT * FROM webhooks ORDER BY name'),
	events: EVENTS,
	households: all<{ id: string; name: string }>('SELECT id, name FROM households ORDER BY created_at')
});

function read(f: FormData) {
	const url = String(f.get('url') ?? '').trim();
	try {
		checkOutboundUrl(url);
	} catch {
		return null;
	}
	return {
		name: String(f.get('name') ?? '').trim() || new URL(url).hostname,
		url,
		events: JSON.stringify(f.getAll('events').map(String).filter((e) => e in EVENTS)),
		daily: /^\d{2}:\d{2}$/.test(String(f.get('daily') ?? '')) ? String(f.get('daily')) : null,
		household: String(f.get('household') || 'home')
	};
}

export const actions = {
	save: async ({ request, locals }) => {
		const f = await request.formData();
		const h = read(f);
		if (!h) return fail(400, { error: translate(locals.locale, 'The address must start with http:// or https://, and can’t be localhost, a loopback or a link-local address.') });
		const id = String(f.get('id') || '');
		if (id) run('UPDATE webhooks SET name=?, url=?, events=?, daily_at=?, enabled=?, household_id=? WHERE id=?', h.name, h.url, h.events, h.daily, f.get('enabled') === 'on', h.household, id);
		else run('INSERT INTO webhooks (id, name, url, events, daily_at, household_id) VALUES (?,?,?,?,?,?)', uid(), h.name, h.url, h.events, h.daily, h.household);
		return { saved: true };
	},
	remove: async ({ request }) => {
		run('DELETE FROM webhooks WHERE id = ?', String((await request.formData()).get('id')));
	},
	test: async ({ request }) => ({ tested: (await testHook(String((await request.formData()).get('id')))) ? 'ok' : 'failed' })
};
