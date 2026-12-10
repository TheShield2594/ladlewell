import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-search-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { run } = await import('./db');
const { saveRecipe, listRecipes, queryFromParams } = await import('./recipes');
const { invalidate } = await import('./foods');

const names = (q: Parameters<typeof listRecipes>[1]) => listRecipes(null, q).items.map((r) => r.name).sort();

saveRecipe({ name: 'Salad', ingredients: [{ food: 'tomatoes' }, { food: 'salt | pepper' }], steps: [], tags: ['quick', 'veg'] });
saveRecipe({ name: 'Soup', ingredients: [{ food: 'onion' }], steps: [], tags: ['quick'] });
for (let i = 0; i < 6; i++) saveRecipe({ name: `Dish ${i}`, ingredients: [], steps: [] });

describe('library search', () => {
	it('matches any or all of a kind', () => {
		expect(names({ tags: ['quick', 'veg'] })).toEqual(['Salad', 'Soup']);
		expect(names({ tags: ['quick', 'veg'], tagsAll: true })).toEqual(['Salad']);
	});

	it('keeps a food name with "|" as one value', () => {
		const q = queryFromParams(new URLSearchParams([['food', 'salt | pepper']]));
		expect(q.foods).toEqual(['salt | pepper']);
		expect(names(q)).toEqual(['Salad']);
	});

	it('matches a food by its record on either side, even when the line was saved before the record', () => {
		run("INSERT INTO foods (name, plural) VALUES ('tomato', 'tomatoes')");
		invalidate();
		expect(names({ foods: ['tomato'] })).toEqual(['Salad']);
		expect(names({ foods: ['tomatoes'] })).toEqual(['Salad']);
	});

	it('keeps any seed above zero, so a shuffle pages without repeats', () => {
		for (const seed of ['1000000', '1999998', '7']) {
			const q = queryFromParams(new URLSearchParams({ sort: 'random', seed }));
			expect(q.seed).toBeGreaterThan(0);
			const a = listRecipes(null, { ...q, limit: 4 }).items.map((r) => r.id);
			const b = listRecipes(null, { ...q, limit: 4, offset: 4 }).items.map((r) => r.id);
			expect(new Set([...a, ...b]).size).toBe(8);
		}
	});
});
