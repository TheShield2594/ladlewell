import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { applyMigration, db, get, MIGRATIONS, run } = await import('./db');
const { findRecipeId, getRecipe, isPublic, recipeByShareToken, saveRecipe, setShared, shareToken } = await import('./recipes');
const { addHousehold, householdPreferences, setHouseholdPreferences } = await import('./households');
const { createUser } = await import('./auth');
const { ratingsOf } = await import('./people');
const { setUserRecipe } = await import('./recipes');
const { readRecipeBody } = await import('./api-recipe');

const draft = (name: string) => ({ name, ingredients: [], steps: [] });

describe('a recipe’s address', () => {
	it('is never another recipe’s id', () => {
		const { id } = saveRecipe(draft('Secret stew'));
		expect(saveRecipe(draft(id)).slug).toBe(`${id}-2`);
		expect(saveRecipe(draft('Other'), { slug: id }).slug).toBe('other');
	});

	it('finds the recipe with that id first, however another came to use it', () => {
		const { id } = saveRecipe(draft('Private pie'));
		const other = saveRecipe(draft('Public pie'));
		run('UPDATE recipes SET slug = ? WHERE id = ?', id, other.id);
		setShared(other.id, true);
		expect(getRecipe(id)?.name).toBe('Private pie');
		expect(findRecipeId(id)).toBe(id);
		expect(isPublic(id)).toBe(false);
		setShared(id, true);
		expect(recipeByShareToken(shareToken(id)!)?.name).toBe('Private pie');

		const step = MIGRATIONS[27];
		applyMigration(db, step);
		expect(get<{ slug: string }>('SELECT slug FROM recipes WHERE id = ?', other.id)!.slug).toMatch(/^recipe-[0-9a-f]{16}$/);
		expect(get<{ slug: string }>('SELECT slug FROM recipes WHERE id = ?', id)!.slug).toBe('private-pie');
	});

	it('isn’t told to people who can’t see the recipe', () => {
		const away = addHousehold('Away');
		setHouseholdPreferences(away, { ...householdPreferences(away), separateLibrary: true });
		const ann = createUser('ann@x.test', 'Ann', null);
		setUserRecipe(ann, saveRecipe(draft('Theirs'), { householdId: away }).id, { rating: 5 });
		setUserRecipe(ann, saveRecipe(draft('Ours'), { householdId: 'home' }).id, { rating: 4 });
		expect(ratingsOf(ann, 'home').map((r) => r.name)).toEqual(['Ours']);
	});
});

describe('a recipe far too long to be one', () => {
	const lines = Array.from({ length: 1001 }, () => ({ food: 'egg' }));
	it('is turned down', () => {
		expect(() => saveRecipe({ ...draft('Long'), ingredients: lines })).toThrow('too long');
		expect(() => readRecipeBody({ ingredients: lines.map(() => 'egg') })).toThrow(expect.objectContaining({ status: 413 }));
		expect(() => readRecipeBody({ steps: ['x'.repeat(100_001)] })).toThrow(expect.objectContaining({ status: 413 }));
	});
	it('keeps substitutes of every food it names', () => {
		saveRecipe({ ...draft('Subs'), ingredients: [{ food: 'buttermilk', foodSubstitutes: ['kefir'] }, { food: 'Buttermilk', foodSubstitutes: ['milk'] }, { food: 'lard', foodSubstitutes: ['butter'] }] });
		const subs = (name: string) => JSON.parse(get<{ s: string }>('SELECT substitutes AS s FROM foods WHERE name = ?', name)!.s);
		expect([subs('buttermilk'), subs('lard')]).toEqual([['kefir'], ['butter']]);
	});
});
