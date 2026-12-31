import { isEmail } from '$lib/email';
import { fail, redirect } from '@sveltejs/kit';
import { resettableAccount } from '$lib/server/accounts';
import { createReset } from '$lib/server/auth';
import { limiter } from '$lib/server/limiter';
import { resetMailReady, trySend } from '$lib/server/mail';
import { siteSettings } from '$lib/server/settings';
import { translate } from '$lib/i18n/core';

/** One link per account every two minutes, and a few per address: behind a proxy, many people can share one. */
const perEmail = limiter(1, 2);
const perAddress = limiter(10, 2);

export const load = ({ locals }) => {
	if (locals.user) throw redirect(303, '/');
	return { mail: resetMailReady() };
};

export const actions = {
	default: async ({ request, url, getClientAddress, locals }) => {
		const email = String((await request.formData()).get('email') ?? '').trim().toLowerCase();
		if (!isEmail(email)) return fail(400, { email, error: translate(locals.locale, 'Enter the email you sign in with.') });
		if (!resetMailReady()) return fail(400, { email, error: translate(locals.locale, 'Email isn’t set up on this server. Ask an admin for a reset link.') });
		// Same answer whether or not the account exists; throttle per address and per client.
		if (!perAddress.take(getClientAddress()) || !perEmail.take(email)) return { sent: true };
		const u = resettableAccount(email);
		if (u) {
			const link = `${url.origin}/reset/${createReset(u.id, 2)}`;
			const site = siteSettings().name;
			// Not waited for: how long the answer takes would tell whether the account exists.
			void trySend({
				to: email,
				subject: translate(locals.locale, 'Reset your {site} password', { site }),
				text: translate(locals.locale, 'Hi {name},\n\nSomeone asked to reset the password for your {site} account. If it was you, open this link within two hours:\n\n{link}\n\nIf it wasn\'t, you can ignore this email; your password stays the same.\n', { name: u.name, site, link })
			}).then((problem) => problem && console.error('[mail] a reset link wasn’t sent:', problem));
		}
		return { sent: true };
	}
};
