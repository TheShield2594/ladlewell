import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { requireAdmin } from '$lib/server/guards';
import { getSetting, setSetting, siteSettings } from '$lib/server/settings';
import { recipeActions } from '$lib/server/recipe-actions';
import { checkOutboundUrl } from '$lib/server/outbound';
import { brand, clearBrand, saveBrand, ICONS } from '$lib/server/brand';
import { ldapConfig, oidcConfig } from '$lib/server/sso';
import { mailConfig, mailFromEnv, sendMail, type MailConfig } from '$lib/server/mail';

export const load = ({ locals }) => {
	requireAdmin(locals);
	const saved = getSetting<Partial<MailConfig>>('smtp', {});
	return {
		site: siteSettings(),
		actions: recipeActions(),
		smtp: { host: saved.host ?? '', port: saved.port ?? '', security: saved.security ?? 'starttls', user: saved.user ?? '', from: saved.from ?? '', hasPassword: !!saved.password },
		smtpFromEnv: mailFromEnv(),
		brand: brand(),
		sso: (() => {
			const o = oidcConfig();
			const l = ldapConfig();
			return {
				oidc: o ? { name: o.providerName, signup: o.signup, adminGroup: o.adminGroup ?? null, userGroup: o.userGroup ?? null, autoRedirect: o.autoRedirect } : null,
				ldap: l ? { url: l.url, baseDn: l.baseDn, admin: !!l.adminFilter } : null
			};
		})()
	};
};

export const actions = {
	site: async ({ request }) => {
		const f = await request.formData();
		setSetting('name', String(f.get('name') ?? '').trim().slice(0, 60) || 'Ladlewell');
		setSetting('allowSignup', f.get('allowSignup') === 'on');
		setSetting('publicExplore', f.get('publicExplore') === 'on');
		const n = (k: string, min: number, max: number, fallback: number) => {
			const v = Math.round(Number(f.get(k)));
			return Number.isFinite(v) && f.get(k) !== '' && f.get(k) != null ? Math.min(max, Math.max(min, v)) : fallback;
		};
		setSetting('lockoutAttempts', n('lockoutAttempts', 0, 100, 5));
		setSetting('lockoutMinutes', n('lockoutMinutes', 1, 10080, 30));
		const cur = String(f.get('currency') ?? '').trim().toUpperCase();
		if (/^[A-Z]{3}$/.test(cur)) setSetting('currency', cur);
		return { saved: true };
	},
	brand: async ({ request, locals }) => {
		const f = await request.formData();
		const logo = f.get('logo');
		if (!(logo instanceof File) || !logo.size) return fail(400, { brandError: translate(locals.locale, 'Choose an image first.') });
		const icons = Object.fromEntries(ICONS.map((n) => [n, f.get(n)]).filter(([, v]) => v instanceof File)) as Record<string, File>;
		try {
			await saveBrand(logo, icons, String(f.get('background') ?? ''));
		} catch (e) {
			return fail(400, { brandError: (e as Error).message });
		}
		return { brandSaved: true };
	},
	clearBrand: () => {
		clearBrand();
		return { brandSaved: true };
	},
	smtp: async ({ request }) => {
		const f = await request.formData();
		const old = getSetting<Partial<MailConfig>>('smtp', {});
		const security = String(f.get('security'));
		const password = String(f.get('password') ?? '');
		setSetting('smtp', {
			host: String(f.get('host') ?? '').trim(),
			port: Number(f.get('port')) || undefined,
			security: ['tls', 'starttls', 'none'].includes(security) ? security : 'starttls',
			user: String(f.get('user') ?? '').trim(),
			password: f.get('clearPassword') === 'on' ? '' : password || old.password || '',
			from: String(f.get('from') ?? '').trim()
		});
		return { smtpSaved: true };
	},
	testMail: async ({ request, locals }) => {
		const to = String((await request.formData()).get('to') || locals.user!.email);
		try {
			await sendMail({ to, subject: translate(locals.locale, '{site} test email', { site: siteSettings().name }), text: translate(locals.locale, 'If you can read this, email from Ladlewell works.') + '\n' }, mailConfig());
			return { smtpTest: translate(locals.locale, 'Sent to {to}.', { to }) };
		} catch (e) {
			return fail(400, { smtpError: (e as Error).message });
		}
	},
	recipeActions: async ({ request, locals }) => {
		const f = await request.formData();
		const labels = f.getAll('label').map(String);
		const urls = f.getAll('url').map(String);
		const types = f.getAll('type').map(String);
		const list = labels
			.map((label, i) => ({ label: label.trim(), url: (urls[i] ?? '').trim(), type: types[i] === 'post' ? ('post' as const) : ('link' as const) }))
			.filter((a) => a.label && a.url);
		if (list.some((a) => !/^https?:\/\//i.test(a.url))) return fail(400, { actionsError: translate(locals.locale, 'Links must start with http:// or https://') });
		for (const a of list.filter((a) => a.type === 'post')) {
			try {
				// Placeholders only fill in the path or query; the host has to be allowed as typed.
				checkOutboundUrl(a.url.replace(/\{(name|slug|url|id)\}/g, 'x'));
			} catch (e) {
				return fail(400, { actionsError: translate(locals.locale, '“{label}” can’t send to that address: {reason}', { label: a.label, reason: (e as Error).message }) });
			}
		}
		setSetting('recipe_actions', list);
		return { actionsSaved: true };
	}
};
