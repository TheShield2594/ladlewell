import { fail } from '@sveltejs/kit';
import { all, run, uid } from '$lib/server/db';
import { EVENTS, testHook } from '$lib/server/webhooks';

export const load = () => ({
	hooks: all<{ id: string; name: string; url: string; events: string; daily_at: string | null; enabled: number; last_status: string | null }>('SELECT * FROM webhooks ORDER BY name'),
	events: EVENTS
});

function read(f: FormData) {
	const url = String(f.get('url') ?? '').trim();
	if (!/^https?:\/\//i.test(url)) return null;
	return {
		name: String(f.get('name') ?? '').trim() || new URL(url).hostname,
		url,
		events: JSON.stringify(f.getAll('events').map(String).filter((e) => e in EVENTS)),
		daily: /^\d{2}:\d{2}$/.test(String(f.get('daily') ?? '')) ? String(f.get('daily')) : null
	};
}

export const actions = {
	save: async ({ request }) => {
		const f = await request.formData();
		const h = read(f);
		if (!h) return fail(400, { error: 'The address must start with http:// or https://' });
		const id = String(f.get('id') || '');
		if (id) run('UPDATE webhooks SET name=?, url=?, events=?, daily_at=?, enabled=? WHERE id=?', h.name, h.url, h.events, h.daily, f.get('enabled') === 'on', id);
		else run('INSERT INTO webhooks (id, name, url, events, daily_at) VALUES (?,?,?,?,?)', uid(), h.name, h.url, h.events, h.daily);
		return { saved: true };
	},
	remove: async ({ request }) => {
		run('DELETE FROM webhooks WHERE id = ?', String((await request.formData()).get('id')));
	},
	test: async ({ request }) => ({ tested: (await testHook(String((await request.formData()).get('id')))) ? 'ok' : 'failed' })
};
