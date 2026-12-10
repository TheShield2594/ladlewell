import { error } from '@sveltejs/kit';
import { getRecipe } from '$lib/server/recipes';
import { recipePdf } from '$lib/server/pdf';
import { siteSettings } from '$lib/server/settings';

/** One recipe as a PDF to keep, print or send. */
export const GET = async ({ params, locals }) => {
	const r = getRecipe(params.slug, locals.user?.id);
	if (!r) throw error(404);
	const pdf = await recipePdf(r, { site: siteSettings().name, locale: locals.locale });
	return new Response(pdf as BodyInit, {
		headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${r.slug}.pdf"`, 'cache-control': 'private, no-store' }
	});
};
