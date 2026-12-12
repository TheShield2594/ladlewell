import { error, json } from '@sveltejs/kit';
import { deleteProvider, saveProvider } from '$lib/server/ai';
import { findProvider, providerInput, publicProvider } from '$lib/server/ai-api';
import { requireAdmin } from '$lib/server/guards';

const editable = (id: string) => {
	const p = findProvider(id);
	if (!p) throw error(404, 'No such provider');
	if (p.fromEnv) throw error(409, 'This provider comes from environment variables; change those instead.');
	return p;
};

export const GET = ({ params, locals }) => {
	requireAdmin(locals, 'Only admins can manage AI providers.');
	const p = findProvider(params.id);
	if (!p) throw error(404, 'No such provider');
	return json(publicProvider(p));
};

/** Change a provider; fields left out keep their values. */
export const PUT = async ({ params, locals, request }) => {
	requireAdmin(locals, 'Only admins can manage AI providers.');
	const p = editable(params.id);
	// Removed while the request arrived: don't bring it back under a new id.
	if (!saveProvider(p.id, providerInput(await request.json().catch(() => null), p))) throw error(404, 'No such provider');
	return json(publicProvider(findProvider(p.id)!));
};

export const DELETE = ({ params, locals }) => {
	requireAdmin(locals, 'Only admins can manage AI providers.');
	deleteProvider(editable(params.id).id);
	return new Response(null, { status: 204 });
};
