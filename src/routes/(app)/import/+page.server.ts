import { fail, redirect } from '@sveltejs/kit';
import { mealieApi, openFile, recentImports, startImport, SOURCE_LABELS } from '$lib/server/importers';
import { translate } from '$lib/i18n/core';
import type { ImportOptions } from '$lib/server/importers/types';

export const load = ({ url, locals }) => ({ recent: recentImports(10, locals.user!.isAdmin ? undefined : locals.user!.id), labels: SOURCE_LABELS, welcome: url.searchParams.has('welcome') });

function options(f: FormData): ImportOptions {
	const d = String(f.get('duplicates') ?? 'skip');
	return {
		duplicates: d === 'update' || d === 'copy' ? d : 'skip',
		includeMealPlan: f.get('mealPlan') === 'on',
		includeShopping: f.get('shopping') === 'on',
		includePantry: f.get('pantry') === 'on'
	};
}

export const actions = {
	mealie: async ({ request, locals }) => {
		const f = await request.formData();
		const baseUrl = String(f.get('url') ?? '').trim();
		const token = String(f.get('token') ?? '').trim();
		if (!baseUrl || !token) return fail(400, { mealieError: translate(locals.locale, 'Add your Mealie address and an API token.'), url: baseUrl });
		// Check the connection before going to the background, so typos surface right here.
		let bundle;
		try {
			bundle = await mealieApi({ baseUrl, token });
		} catch (e) {
			return fail(400, { mealieError: (e as Error).message, url: baseUrl });
		}
		const id = startImport(() => bundle, 'mealie-api', locals.user!.id, options(f));
		throw redirect(303, `/import/${id}`);
	},
	file: async ({ request, locals }) => {
		const f = await request.formData();
		const file = f.get('file');
		if (!(file instanceof File) || !file.size) return fail(400, { fileError: translate(locals.locale, 'Choose a file to import.') });
		const bytes = new Uint8Array(await file.arrayBuffer());
		let bundle;
		try {
			bundle = openFile(bytes, file.name, { userEmail: locals.user!.email });
		} catch (e) {
			return fail(400, { fileError: (e as Error).message });
		}
		const id = startImport(() => bundle, bundle.source, locals.user!.id, options(f));
		throw redirect(303, `/import/${id}`);
	}
};
