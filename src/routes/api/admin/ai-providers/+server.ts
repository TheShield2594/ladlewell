import { json } from '@sveltejs/kit';
import { aiProviders, saveProvider, taskDefaults } from '$lib/server/ai';
import { findProvider, providerInput, publicProvider } from '$lib/server/ai-api';
import { requireAdmin } from '$lib/server/guards';

/** Every AI provider (keys left out) and which one each task uses. */
export const GET = ({ locals }) => {
	requireAdmin(locals, 'Only admins can manage AI providers.');
	return json({ providers: aiProviders().map(publicProvider), tasks: taskDefaults() });
};

/** Add a provider: {name, baseUrl, model, apiKey?, headers?, params?, timeoutSeconds?} */
export const POST = async ({ locals, request }) => {
	requireAdmin(locals, 'Only admins can manage AI providers.');
	const id = saveProvider(null, providerInput(await request.json().catch(() => null)))!;
	return json(publicProvider(findProvider(id)!), { status: 201 });
};
