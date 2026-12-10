import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
delete process.env.AI_BASE_URL;
delete process.env.AI_MODEL;
const { setSetting, getSetting } = await import('./settings');
const ai = await import('./ai');

// A fake OpenAI-compatible server that records what it was sent.
const seen: { auth?: string; extra?: string; body: any }[] = [];
let server: http.Server;
let base = '';
beforeAll(async () => {
	server = http.createServer((req, res) => {
		let raw = '';
		req.on('data', (c) => (raw += c));
		req.on('end', () => {
			const body = JSON.parse(raw);
			seen.push({ auth: req.headers.authorization, extra: req.headers['x-extra'] as string | undefined, body });
			const reply = body.response_format ? '{"ingredients":[{"quantity":2,"unit":"cup","food":"flour","note":null}]}' : 'ready';
			res.setHeader('content-type', 'application/json');
			res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }));
		});
	});
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	base = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`;
});
afterAll(() => server.close());

describe('AI providers', () => {
	it('turns the single provider of earlier versions into saved providers', () => {
		setSetting('ai.baseUrl', 'https://api.example.com/v1');
		setSetting('ai.model', 'small');
		setSetting('ai.apiKey', 'sk-1');
		setSetting('ai.visionModel', 'eyes');
		const list = ai.aiProviders();
		expect(list.map((p) => [p.model, p.apiKey])).toEqual([['small', 'sk-1'], ['eyes', 'sk-1']]);
		expect(ai.providerFor('image')?.model).toBe('eyes');
		expect(ai.providerFor('parse')?.model).toBe('small');
		expect(getSetting('ai.baseUrl', null)).toBe(null);
		for (const p of list) ai.deleteProvider(p.id);
		expect(ai.aiProviders()).toEqual([]);
	});

	it('keeps the old provider when the first thing done is adding a new one, and an env-only key', () => {
		setSetting('ai.migrated', false);
		setSetting('ai.baseUrl', 'https://old.example/v1');
		setSetting('ai.model', 'old');
		process.env.AI_API_KEY = 'sk-env';
		try {
			const added = ai.saveProvider(null, { name: 'New', baseUrl: 'https://new.example/v1', model: 'new', headers: {}, params: {}, timeoutSeconds: 30 })!;
			expect(ai.aiProviders().map((p) => [p.model, p.apiKey])).toEqual([['old', 'sk-env'], ['new', '']]);
			expect(ai.saveProvider('gone', { name: 'x', baseUrl: base, model: 'x', headers: {}, params: {}, timeoutSeconds: 30 })).toBe(null);
			for (const p of ai.aiProviders()) ai.deleteProvider(p.id);
			expect(added).toBeTruthy();
		} finally {
			delete process.env.AI_API_KEY;
		}
	});

	it('uses the provider chosen for a task, with its headers, parameters and key', async () => {
		const general = ai.saveProvider(null, { name: 'General', baseUrl: base, apiKey: 'sk-general', model: 'general', headers: {}, params: {}, timeoutSeconds: 30 })!;
		const parser = ai.saveProvider(null, { name: 'Parser', baseUrl: base, apiKey: 'sk-parser', model: 'parser', headers: { 'X-Extra': 'yes', Authorization: 'Token abc' }, params: { temperature: 0.9, max_tokens: 50 }, timeoutSeconds: 30 })!;
		ai.setTaskDefault('parse', parser);
		expect(ai.providerFor('import')?.id).toBe(general);
		const out = await ai.parseIngredientsAi(['2 cups flour']);
		expect(out).toEqual([{ quantity: 2, unit: 'cup', food: 'flour', note: null }]);
		const req = seen.at(-1)!;
		expect(req.extra).toBe('yes');
		expect(req.auth).toBe('Token abc'); // a custom header replaces the key's
		expect(req.body.temperature).toBe(0.9);
		expect(req.body.max_tokens).toBe(50);
		// Saving without a key keeps the saved one
		ai.saveProvider(general, { name: 'General', baseUrl: base, model: 'general', headers: {}, params: {}, timeoutSeconds: 30 });
		expect(ai.aiProviders().find((p) => p.id === general)?.apiKey).toBe('sk-general');
		ai.deleteProvider(parser);
		expect(ai.taskDefaults().parse).toBe('');
	});

	it('edits and resets prompts', async () => {
		expect(ai.setPrompt('nope', 'x')).toBe(false);
		ai.setPrompt('parse-ingredients', 'Split these lines, please.');
		expect(ai.prompts().find((p) => p.name === 'parse-ingredients')?.overridden).toBe(true);
		await ai.parseIngredientsAi(['2 cups flour']);
		expect(seen.at(-1)!.body.messages[0].content).toBe('Split these lines, please.');
		ai.setPrompt('parse-ingredients', '');
		expect(ai.prompt('parse-ingredients')).toBe(ai.builtinPrompt('parse-ingredients')!.text);
	});

	it('reads header lines', () => {
		expect(ai.parseHeaders('X-A: 1\n\nX-B:two words')).toEqual({ headers: { 'X-A': '1', 'X-B': 'two words' }, bad: null });
		expect(ai.parseHeaders('no colon here').bad).toBe('no colon here');
	});
});
