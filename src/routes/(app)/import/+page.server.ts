import { fail, redirect } from '@sveltejs/kit';
import { mealieApi, openFile, importsFull, recentImports, startImport, SOURCE_LABELS } from '$lib/server/importers';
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
		if (importsFull(locals.user!.id)) return fail(429, { mealieError: translate(locals.locale, 'An import of yours is still running. Wait for it to finish.'), url: baseUrl });
		// Check the connection before going to the background, so typos surface right here.
		let bundle;
		try {
			bundle = await mealieApi({ baseUrl, token, loopback: locals.user!.isAdmin, publicOnly: !locals.user!.isAdmin });
		} catch (e) {
			// How an address answered tells what's there: only admins may look around the server's network.
			const why = locals.user!.isAdmin ? (e as Error).message : translate(locals.locale, 'Couldn’t connect to Mealie with that address and token.');
			return fail(400, { mealieError: why, url: baseUrl });
		}
		const id = startImport(() => bundle, 'mealie-api', locals.user!.id, options(f));
		throw redirect(303, `/import/${id}`);
	},
	file: async ({ request, locals }) => {
		if (importsFull(locals.user!.id)) return fail(429, { fileError: translate(locals.locale, 'An import of yours is still running. Wait for it to finish.') });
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
