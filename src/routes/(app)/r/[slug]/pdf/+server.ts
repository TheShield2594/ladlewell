import { recipeFor } from '$lib/server/recipe-access';
import { recipePdf } from '$lib/server/pdf';
import { siteSettings } from '$lib/server/settings';

/** One recipe as a PDF to keep, print or send. */
export const GET = async ({ params, locals }) => {
	const r = recipeFor(locals, params.slug);
	const pdf = await recipePdf(r, { site: siteSettings().name, locale: locals.locale });
	return new Response(pdf as BodyInit, {
		headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${r.slug}.pdf"`, 'cache-control': 'private, no-store' }
	});
};
