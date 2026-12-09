import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { aiConfig, chat } from '$lib/server/ai';
import { setSetting } from '$lib/server/settings';

export const load = () => {
	const c = aiConfig();
	return {
		ai: { baseUrl: c.baseUrl, model: c.model, visionModel: c.visionModel, hasKey: !!c.apiKey },
		fromEnv: !!(process.env.AI_BASE_URL || process.env.AI_MODEL)
	};
};

export const actions = {
	save: async ({ request, locals }) => {
		const f = await request.formData();
		const baseUrl = String(f.get('baseUrl') ?? '').trim();
		if (baseUrl && !/^https?:\/\//i.test(baseUrl)) return fail(400, { error: translate(locals.locale, 'The address must start with http:// or https://') });
		setSetting('ai.baseUrl', baseUrl);
		setSetting('ai.model', String(f.get('model') ?? '').trim());
		setSetting('ai.visionModel', String(f.get('visionModel') ?? '').trim());
		const key = String(f.get('apiKey') ?? '');
		if (key && key !== '••••••••') setSetting('ai.apiKey', key.trim());
		if (f.get('clearKey') === 'on') setSetting('ai.apiKey', '');
		return { saved: true };
	},
	test: async ({ locals }) => {
		try {
			const out = await chat([{ role: 'user', content: 'Reply with the single word: ready' }]);
			return { tested: translate(locals.locale, 'It answered: “{reply}”', { reply: out.trim().slice(0, 80) }) };
		} catch (e) {
			return fail(400, { error: (e as Error).message });
		}
	}
};
