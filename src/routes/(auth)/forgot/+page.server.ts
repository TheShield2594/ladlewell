import { fail, redirect } from '@sveltejs/kit';
import { get } from '$lib/server/db';
import { createReset } from '$lib/server/auth';
import { mailReady, trySend } from '$lib/server/mail';
import { siteSettings } from '$lib/server/settings';
import { translate } from '$lib/i18n/core';

const recent = new Map<string, number>();

export const load = ({ locals }) => {
	if (locals.user) throw redirect(303, '/');
	return { mail: mailReady() };
};

export const actions = {
	default: async ({ request, url, getClientAddress, locals }) => {
		const email = String((await request.formData()).get('email') ?? '').trim().toLowerCase();
		if (!email.includes('@')) return fail(400, { email, error: translate(locals.locale, 'Enter the email you sign in with.') });
		if (!mailReady()) return fail(400, { email, error: translate(locals.locale, 'Email isn’t set up on this server. Ask an admin for a reset link.') });
		// Same answer whether or not the account exists; throttle per address and per client.
		const now = Date.now();
		for (const [k, t] of recent) if (now - t > 120_000) recent.delete(k);
		const keys = [`e:${email}`, `ip:${getClientAddress()}`];
		if (keys.some((k) => recent.has(k))) return { sent: true };
		keys.forEach((k) => recent.set(k, now));
		const u = get<{ id: string; name: string; password_hash: string }>('SELECT id, name, password_hash FROM users WHERE lower(email) = ?', email);
		if (u && u.password_hash !== '!') {
			const link = `${url.origin}/reset/${createReset(u.id, 2)}`;
			const site = siteSettings().name;
			await trySend({
				to: email,
				subject: translate(locals.locale, 'Reset your {site} password', { site }),
				text: translate(locals.locale, 'Hi {name},\n\nSomeone asked to reset the password for your {site} account. If it was you, open this link within two hours:\n\n{link}\n\nIf it wasn\'t, you can ignore this email; your password stays the same.\n', { name: u.name, site, link })
			});
		}
		return { sent: true };
	}
};
