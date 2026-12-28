import { siteSettings } from '$lib/server/settings';
import { iconLinks } from '$lib/server/brand';

// The browser loads the one catalog `locale` needs as a file of its own (see +layout.ts).
export const load = ({ locals, cookies }) => ({ user: locals.user, locale: locals.locale, theme: cookies.get('theme') ?? 'auto', siteName: siteSettings().name, icons: iconLinks() });
