import { browser } from '$app/environment';
import { loadCatalog } from '$lib/i18n/files';

/** The browser needs the page's language before it renders anything: on the first page, and when someone changes theirs. */
export const load = async ({ data }) => {
	if (browser) await loadCatalog(data.locale);
	return data;
};
