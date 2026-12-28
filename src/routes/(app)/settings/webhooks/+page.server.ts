import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { requireAdmin } from '$lib/server/guards';
import { allHouseholds } from '$lib/server/households';
import { EVENTS, removeWebhook, saveWebhook, testHook, webhookList, type WebhookInput } from '$lib/server/webhooks';
import { checkOutboundUrl } from '$lib/server/outbound';

export const load = ({ locals }) => {
	requireAdmin(locals);
	return { hooks: webhookList(), events: EVENTS, households: allHouseholds() };
};

function read(f: FormData): WebhookInput | null {
	const url = String(f.get('url') ?? '').trim();
	try {
		checkOutboundUrl(url);
	} catch {
		return null;
	}
	return {
		name: String(f.get('name') ?? '').trim() || new URL(url).hostname,
		url,
		events: f.getAll('events').map(String),
		daily: String(f.get('daily') ?? '') || null,
		householdId: String(f.get('household') || 'home'),
		enabled: f.get('enabled') === 'on'
	};
}

export const actions = {
	save: async ({ request, locals }) => {
		const f = await request.formData();
		const h = read(f);
		if (!h) return fail(400, { error: translate(locals.locale, 'The address must start with http:// or https://, and can’t be localhost, a loopback or a link-local address.') });
		saveWebhook(h, String(f.get('id') || '') || undefined);
		return { saved: true };
	},
	remove: async ({ request }) => {
		removeWebhook(String((await request.formData()).get('id')));
	},
	test: async ({ request }) => ({ tested: (await testHook(String((await request.formData()).get('id')))) ? 'ok' : 'failed' })
};
