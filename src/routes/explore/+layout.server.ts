import { error } from '@sveltejs/kit';
import { exploreEnabled } from '$lib/server/explore';
import { translate } from '$lib/i18n/core';

export const load = ({ locals }) => {
	if (!exploreEnabled()) throw error(404, translate(locals.locale, 'Not found'));
	return {};
};
