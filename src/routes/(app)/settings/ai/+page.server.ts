import { fail } from '@sveltejs/kit';
import { translate } from '$lib/i18n/core';
import { requireAdmin } from '$lib/server/guards';
import { AI_TASKS, aiProviders, chatWith, deleteProvider, parseHeaders, prompts, saveProvider, setPrompt, setTaskDefault, taskDefaults, type AiTask } from '$lib/server/ai';

export const load = ({ locals }) => {
	requireAdmin(locals);
	return {
		// Keys stay on the server: the page only learns whether one is saved.
		providers: aiProviders().map(({ apiKey, ...p }) => ({ ...p, hasKey: !!apiKey })),
		tasks: taskDefaults(),
		prompts: prompts()
	};
};

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export const actions = {
	saveProvider: async ({ request, locals }) => {
		const f = await request.formData();
		const id = str(f, 'id') || null;
		const err = (error: string) => fail(400, { error, id });
		const baseUrl = str(f, 'baseUrl');
		const model = str(f, 'model');
		if (!/^https?:\/\//i.test(baseUrl)) return err(translate(locals.locale, 'The address must start with http:// or https://'));
		if (!model) return err(translate(locals.locale, 'Name the model to use.'));
		const { headers, bad } = parseHeaders(String(f.get('headers') ?? ''));
		if (bad) return err(translate(locals.locale, 'Write each header as “Name: value”. This line isn’t: {line}', { line: bad }));
		let params: Record<string, unknown> = {};
		const rawParams = str(f, 'params');
		if (rawParams) {
			try {
				params = JSON.parse(rawParams);
			} catch {
				return err(translate(locals.locale, 'The extra parameters must be a JSON object, like {"temperature": 0.7}.'));
			}
			if (!params || typeof params !== 'object' || Array.isArray(params)) return err(translate(locals.locale, 'The extra parameters must be a JSON object, like {"temperature": 0.7}.'));
		}
		const key = String(f.get('apiKey') ?? '');
		const apiKey = f.get('clearKey') === 'on' ? null : key && key !== '••••••••' ? key.trim() : id ? undefined : null;
		const saved = saveProvider(id, { name: str(f, 'name') || model, baseUrl, model, apiKey, headers, params, timeoutSeconds: Number(f.get('timeout')) || 60 });
		if (!saved) return err(translate(locals.locale, 'That provider is gone.'));
		return { saved };
	},
	deleteProvider: async ({ request }) => {
		deleteProvider(str(await request.formData(), 'id'));
	},
	tasks: async ({ request }) => {
		const f = await request.formData();
		for (const t of AI_TASKS) setTaskDefault(t as AiTask, str(f, t));
		return { tasksSaved: true };
	},
	test: async ({ request, locals }) => {
		const id = str(await request.formData(), 'id');
		const p = aiProviders().find((x) => x.id === id);
		if (!p) return fail(404, { error: translate(locals.locale, 'That provider is gone.'), id });
		try {
			const out = await chatWith(p, [{ role: 'user', content: 'Reply with the single word: ready' }]);
			return { tested: translate(locals.locale, 'It answered: “{reply}”', { reply: out.trim().slice(0, 80) }), id };
		} catch (e) {
			return fail(400, { error: (e as Error).message, id });
		}
	},
	prompt: async ({ request }) => {
		const f = await request.formData();
		const name = str(f, 'name');
		setPrompt(name, f.get('reset') ? null : String(f.get('text') ?? ''));
		return { promptSaved: name };
	}
};
