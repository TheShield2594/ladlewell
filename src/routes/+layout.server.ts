import { siteSettings } from '$lib/server/settings';

export const load = ({ locals, cookies }) => ({ user: locals.user, theme: cookies.get('theme') ?? 'auto', siteName: siteSettings().name });
