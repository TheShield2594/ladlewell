import { error } from '@sveltejs/kit';
import { exploreCookbook } from '$lib/server/explore';
import { translate } from '$lib/i18n/core';

export const load = ({ params, url, locals }) => {
	const found = exploreCookbook(params.slug, url.searchParams);
	if (!found) throw error(404, translate(locals.locale, 'Cookbook not found'));
	return found;
};
