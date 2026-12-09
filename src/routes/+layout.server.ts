import { siteSettings } from '$lib/server/settings';
import { iconLinks } from '$lib/server/brand';

export const load = ({ locals, cookies }) => ({ user: locals.user, theme: cookies.get('theme') ?? 'auto', siteName: siteSettings().name, icons: iconLinks() });
