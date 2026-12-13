import { catalogFor } from '$lib/i18n/core';
import { siteSettings } from '$lib/server/settings';
import { iconLinks } from '$lib/server/brand';

// `catalog` is the one language the browser needs; every other catalog stays on the server (issue #46).
export const load = ({ locals, cookies }) => ({ user: locals.user, locale: locals.locale, catalog: catalogFor(locals.locale), theme: cookies.get('theme') ?? 'auto', siteName: siteSettings().name, icons: iconLinks() });
