import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { run } = await import('./db');
const webhooks = await import('./webhooks');
const cookbooks = await import('./cookbooks');
const households = await import('./households');
const importers = await import('./importers');

describe('webhooks', () => {
	it('keep known events and a valid daily time only', () => {
		const id = webhooks.saveWebhook({ name: 'Bot', url: 'https://hooks.example/x', events: ['recipe.created', 'nope'], daily: '7am', householdId: 'home' });
		expect(webhooks.webhookList()).toMatchObject([{ id, name: 'Bot', events: '["recipe.created"]', daily_at: null, enabled: 1 }]);
		webhooks.saveWebhook({ name: 'Bot', url: 'https://hooks.example/x', events: [], daily: '07:30', householdId: 'home', enabled: false }, id);
		expect(webhooks.webhookList()).toMatchObject([{ id, daily_at: '07:30', enabled: 0, events: '[]' }]);
		webhooks.removeWebhook(id);
		expect(webhooks.webhookList()).toEqual([]);
	});
});

describe('cookbooks', () => {
	it('reorder only the ones the viewer can see', () => {
		const away = households.addHousehold('Away');
		const filter = cookbooks.readFilter(new FormData());
		for (const [name, householdId] of [['A', null], ['B', null], ['Hidden', away]] as const) cookbooks.saveCookbook({ name, description: '', filter, householdId });
		const viewer = { isAdmin: false, householdId: 'home' };
		const ids = Object.fromEntries(cookbooks.cookbooks().map((c) => [c.name, c.id]));
		cookbooks.reorderCookbooks(viewer, [ids.Hidden, ids.B, ids.A]);
		expect(cookbooks.cookbooks(viewer).map((c) => c.name)).toEqual(['B', 'A']);
		expect(cookbooks.cookbooks().find((c) => c.name === 'Hidden')!.position).toBe(3);
		cookbooks.deleteCookbook(ids.B);
		expect(cookbooks.cookbooks(viewer).map((c) => c.name)).toEqual(['A']);
		expect(households.householdName(away)).toBe('Away');
	});
});

describe('recent imports', () => {
	it('come newest first with their summaries', () => {
		run("INSERT INTO imports (id, source, status, summary, log, created_at) VALUES ('i1', 'mealie', 'done', '{\"created\":2}', '[]', '2026-01-01 10:00:00'), ('i2', 'paprika', 'running', NULL, '[]', '2026-01-02 10:00:00')");
		expect(importers.recentImports(1)).toMatchObject([{ id: 'i2', source: 'paprika', summary: null, createdAt: '2026-01-02 10:00:00' }]);
		expect(importers.recentImports()[1].summary).toMatchObject({ created: 2 });
	});
});
