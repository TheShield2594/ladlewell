import { error } from '@sveltejs/kit';
import { aiProviders, parseHeaders, type AiProvider, type ProviderInput } from './ai';

/** Shared by the /api/admin/ai-providers routes. */
export const adminOnly = (locals: App.Locals) => {
	if (!locals.user?.isAdmin) throw error(403, 'Only admins can manage AI providers.');
};

/** A provider for the API: the key is never sent back. */
export const publicProvider = ({ apiKey, ...p }: AiProvider) => ({ ...p, hasKey: !!apiKey });
export const findProvider = (id: string) => aiProviders().find((p) => p.id === id) ?? null;

/** Read a provider from JSON. With `existing`, missing fields keep its values and a missing apiKey keeps the saved key. */
export function providerInput(body: any, existing?: AiProvider): ProviderInput {
	if (!body || typeof body !== 'object') throw error(400, 'Send JSON');
	const pick = <T>(k: string, fallback: T): T => (k in body ? body[k] : fallback);
	const baseUrl = String(pick('baseUrl', existing?.baseUrl ?? '')).trim();
	const model = String(pick('model', existing?.model ?? '')).trim();
	if (!/^https?:\/\//i.test(baseUrl)) throw error(400, 'baseUrl must start with http:// or https://');
	if (!model) throw error(400, 'model is required');
	let headers = pick<unknown>('headers', existing?.headers ?? {});
	if (typeof headers === 'string') {
		const h = parseHeaders(headers);
		if (h.bad) throw error(400, `Bad header line: ${h.bad}`);
		headers = h.headers;
	}
	if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw error(400, 'headers must be an object');
	const params = pick<unknown>('params', existing?.params ?? {});
	if (!params || typeof params !== 'object' || Array.isArray(params)) throw error(400, 'params must be an object');
	return {
		name: String(pick('name', existing?.name ?? model)).trim() || model,
		baseUrl,
		model,
		apiKey: 'apiKey' in body ? (body.apiKey ? String(body.apiKey) : null) : existing ? undefined : null,
		headers: Object.fromEntries(Object.entries(headers as object).map(([k, v]) => [k, String(v)])),
		params: params as Record<string, unknown>,
		timeoutSeconds: Number(pick('timeoutSeconds', existing?.timeoutSeconds ?? 120)) || 120
	};
}
