import { error, json } from '@sveltejs/kit';
import { cookbook, deleteCookbook, mayChangeCookbook } from '$lib/server/cookbooks';
import { saveCookbookBody } from '$lib/server/api-cookbook';
import { readBody } from '$lib/server/api-body';

const find = (slug: string, locals: App.Locals) => {
	const book = cookbook(slug, locals.user!);
	if (!book) throw error(404, 'Cookbook not found');
	return book;
};

export const GET = ({ params, locals }) => json(find(params.slug, locals));

/** Change a cookbook. Fields you leave out keep their values; a new name gives it a new slug, which the answer has. */
export const PUT = async ({ params, request, locals }) => {
	const book = find(params.slug, locals);
	return json(saveCookbookBody(await readBody(request), locals.user!, book));
};
export const PATCH = PUT;

export const DELETE = ({ params, locals }) => {
	const book = find(params.slug, locals);
	if (!mayChangeCookbook(book.id, locals.user!)) throw error(403, 'This cookbook belongs to another household');
	deleteCookbook(book.id);
	return new Response(null, { status: 204 });
};
