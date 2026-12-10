import { json } from '@sveltejs/kit';
import { aiProviders, saveProvider, taskDefaults } from '$lib/server/ai';
import { adminOnly, findProvider, providerInput, publicProvider } from '$lib/server/ai-api';

/** Every AI provider (keys left out) and which one each task uses. */
export const GET = ({ locals }) => {
	adminOnly(locals);
	return json({ providers: aiProviders().map(publicProvider), tasks: taskDefaults() });
};

/** Add a provider: {name, baseUrl, model, apiKey?, headers?, params?, timeoutSeconds?} */
export const POST = async ({ locals, request }) => {
	adminOnly(locals);
	const id = saveProvider(null, providerInput(await request.json().catch(() => null)))!;
	return json(publicProvider(findProvider(id)!), { status: 201 });
};
