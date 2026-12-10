import { error, json } from '@sveltejs/kit';
import { builtinPrompt, prompts, setPrompt } from '$lib/server/ai';

const adminOnly = (locals: App.Locals) => {
	if (!locals.user?.isAdmin) throw error(403, 'Only admins can change AI prompts.');
};
const one = (name: string) => {
	const p = prompts().find((x) => x.name === name);
	if (!p) throw error(404, `No prompt called ${name}`);
	return p;
};

/** A prompt as used now, with the built-in text and whether it's been changed. */
export const GET = ({ params, locals }) => {
	adminOnly(locals);
	return json(one(params.name));
};

/** Change a prompt: {"text": "…"}. Empty text resets it. */
export const PUT = async ({ params, locals, request }) => {
	adminOnly(locals);
	if (!builtinPrompt(params.name)) throw error(404, `No prompt called ${params.name}`);
	const body = await request.json().catch(() => null);
	if (!body || typeof body.text !== 'string') throw error(400, 'Send {"text": "…"}');
	setPrompt(params.name, body.text);
	return json(one(params.name));
};

/** Back to the built-in text. */
export const DELETE = ({ params, locals }) => {
	adminOnly(locals);
	if (!setPrompt(params.name, null)) throw error(404, `No prompt called ${params.name}`);
	return json(one(params.name));
};
