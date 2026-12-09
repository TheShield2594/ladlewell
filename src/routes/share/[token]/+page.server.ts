import { error } from '@sveltejs/kit';
import { get } from '$lib/server/db';
import { getRecipe } from '$lib/server/recipes';
import { translate } from '$lib/i18n/core';
export const load = ({ params, locals }) => {
	const id = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', `sharetoken:${params.token}`)?.value;
	const recipe = id ? getRecipe(id) : null;
	if (!recipe) throw error(404, translate(locals.locale, 'This link has expired or was turned off.'));
	return { recipe };
};
