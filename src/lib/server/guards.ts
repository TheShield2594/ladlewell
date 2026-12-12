import { error, fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';

/**
 * Permission checks for routes. `requireAdmin` throws a 403 (for loads and
 * API endpoints); `refused` gives the failure a form action returns, so the page
 * can show it next to the form.
 */

/** Admins only. API endpoints pass their own (untranslated) message; pages get the translated default. */
export function requireAdmin(locals: App.Locals, message?: string) {
	if (!locals.user?.isAdmin) throw error(403, message ?? translate(locals.locale, 'You don’t have permission to do that.'));
	return locals.user;
}

/** A form action's 403, with the message under `field` (where the page shows it). */
export const refused = (locals: App.Locals, field = 'error') => fail(403, { [field]: translate(locals.locale, 'You don’t have permission to do that.') });
