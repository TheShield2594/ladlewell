import { fail } from '@sveltejs/kit';
import { getSetting, setSetting, siteSettings } from '$lib/server/settings';

export const load = () => ({ site: siteSettings(), actions: getSetting<{ label: string; url: string }[]>('recipe_actions', []) });

export const actions = {
	site: async ({ request }) => {
		const f = await request.formData();
		setSetting('name', String(f.get('name') ?? '').trim().slice(0, 60) || 'Ladlewell');
		setSetting('allowSignup', f.get('allowSignup') === 'on');
		return { saved: true };
	},
	recipeActions: async ({ request }) => {
		const f = await request.formData();
		const labels = f.getAll('label').map(String);
		const urls = f.getAll('url').map(String);
		const list = labels
			.map((label, i) => ({ label: label.trim(), url: (urls[i] ?? '').trim() }))
			.filter((a) => a.label && a.url);
		if (list.some((a) => !/^https?:\/\//i.test(a.url))) return fail(400, { actionsError: 'Links must start with http:// or https://' });
		setSetting('recipe_actions', list);
		return { actionsSaved: true };
	}
};
