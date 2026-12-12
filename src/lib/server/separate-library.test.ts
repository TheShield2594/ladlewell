import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { run } = await import('./db');
const auth = await import('./auth');
const recipes = await import('./recipes');
const { householdPreferences, libraryVisible, setHouseholdPreferences } = await import('./households');
const { cookbook, cookbooks, saveCookbook } = await import('./cookbooks');
const { pickRecipe } = await import('./mealplan');
const { recipeFor } = await import('./recipe-access');

run("INSERT INTO households (id, name) VALUES ('next', 'Next door'), ('friend', 'Friend')");
const ana = auth.createUser('ana@x.test', 'Ana', 'password1', true, 'home');
const ned = auth.createUser('ned@x.test', 'Ned', 'password1', false, 'next');
const fay = auth.createUser('fay@x.test', 'Fay', 'password1', false, 'friend');
setHouseholdPreferences('friend', { ...householdPreferences('friend'), separateLibrary: true });

const save = (name: string, userId: string, tags: string[] = []) =>
	recipes.saveRecipe({ name, tags, ingredients: [{ food: 'leek' }], steps: [] }, { userId }).id;
const home = save('Home pie', ana, ['pie']);
const next = save('Next door stew', ned);
const friend = save('Friend curry', fay, ['secret']);
const names = (userId: string) => recipes.listRecipes(userId).items.map((r) => r.name).sort();
const locals = (id: string, householdId: string, isAdmin = false) => ({ user: { id, householdId, isAdmin }, locale: 'en' }) as unknown as App.Locals;

describe('a separate recipe library', () => {
	it('is seen only by its own household, which sees nothing else', () => {
		expect(names(ana)).toEqual(['Home pie', 'Next door stew']);
		expect(names(ned)).toEqual(['Home pie', 'Next door stew']);
		expect(names(fay)).toEqual(['Friend curry']);
	});

	it('hides recipes when opened directly, even from an admin', () => {
		expect(recipeFor(locals(fay, 'friend'), friend).name).toBe('Friend curry');
		expect(() => recipeFor(locals(fay, 'friend'), home)).toThrow();
		expect(() => recipeFor(locals(ana, 'home', true), friend)).toThrow();
		expect(recipes.findRecipeId(friend, 'home')).toBeNull();
		expect(recipes.findRecipeId(home, 'friend')).toBeNull();
		expect(libraryVisible('home', 'next')).toBe(true);
	});

	it('keeps tags, foods, stats and meal-plan picks to what the household sees', () => {
		expect(recipes.listTerms('tag', { visibleTo: 'home' }).map((t) => t.slug)).toEqual(['pie']);
		expect(recipes.listTerms('tag', { visibleTo: 'friend' }).map((t) => t.slug)).toEqual(['secret']);
		expect(recipes.listRecipeFoods('friend')).toEqual([{ name: 'leek', count: 1 }]);
		expect(recipes.kitchenStats('friend').recipes).toBe(1);
		for (let i = 0; i < 10; i++) expect(pickRecipe('2026-12-12', 'dinner', 'friend')).toBe(friend);
		for (let i = 0; i < 10; i++) expect(pickRecipe('2026-12-12', 'dinner', 'home')).not.toBe(friend);
	});

	it('keeps shared cookbooks out of it and its cookbooks to itself', () => {
		saveCookbook({ name: 'Everyone', description: '', filter: {}, householdId: null });
		saveCookbook({ name: 'Fay’s book', description: '', filter: {}, householdId: 'friend' });
		expect(cookbooks({ isAdmin: false, householdId: 'friend' }).map((c) => c.name)).toEqual(['Fay’s book']);
		expect(cookbooks({ isAdmin: false, householdId: 'home' }).map((c) => c.name)).toEqual(['Everyone']);
		expect(cookbook('everyone', { isAdmin: false, householdId: 'friend' })).toBeNull();
		expect(cookbook('fay-s-book', { isAdmin: true, householdId: 'home' })).toBeNull();
	});

	it('links sub-recipes and spots duplicates only within what the household sees', () => {
		const { id } = recipes.saveRecipe({ name: 'Pie dinner', ingredients: [{ food: 'pie', refName: 'Home pie' }], steps: [] }, { userId: fay });
		expect(recipes.getRecipe(id)!.ingredients[0].refSlug ?? null).toBeNull();
		run("UPDATE recipes SET source_url = 'https://example.test/pie' WHERE id = ?", home);
		expect(recipes.slugForSource('https://example.test/pie', 'friend')).toBeNull();
		expect(recipes.slugForSource('https://example.test/pie', 'next')).toBe('home-pie');
	});

	it('joins everyone’s library again when turned off', () => {
		setHouseholdPreferences('friend', { ...householdPreferences('friend'), separateLibrary: false });
		expect(names(ana)).toContain('Friend curry');
		expect(names(fay)).toContain('Home pie');
		setHouseholdPreferences('friend', { ...householdPreferences('friend'), separateLibrary: true });
	});
});
