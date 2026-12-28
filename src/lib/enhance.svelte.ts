/**
 * `use:enhance` that keeps the page when a form can't be sent. SvelteKit's own swaps the page for the error page
 * on a dropped connection or a proxy's timeout, and with it goes everything that was typed. Here the page stays,
 * and FormAlert (in the root layout) says what happened. Use it in place of the one from $app/forms.
 */
import { enhance as kitEnhance } from '$app/forms';
import type { SubmitFunction } from '@sveltejs/kit';
import { t } from '$lib/i18n';

let message = $state('');
export const formAlert = {
	get message() { return message; },
	say(what: string) { message = what; },
	clear() { message = ''; }
};

/** What to say about a form that failed: the server's own words when it turned the form down, or that it didn't get through. */
export function failure(result: { status?: number; error?: unknown }): string {
	const said = (result.error as { message?: string } | null | undefined)?.message;
	// Only an answer has a status. A 5xx says "Internal Error", which helps nobody.
	return result.status && result.status >= 400 && result.status < 500 && said ? said : t('That didn’t go through. Check your connection and try again; what you entered is still here.');
}

/**
 * A form's own callback still runs after a failure, so it can put its buttons back: `result.type` is 'error', and
 * `update` does nothing.
 */
export function enhance(form: HTMLFormElement, submit?: SubmitFunction) {
	return kitEnhance(form, async (input) => {
		formAlert.clear();
		const done = await submit?.(input);
		return async (event) => {
			if (event.result.type !== 'error') return done ? done(event) : event.update();
			message = failure(event.result);
			await done?.({ ...event, update: async () => {} });
		};
	});
}
