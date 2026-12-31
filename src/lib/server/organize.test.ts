import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run, uid } = await import('./db');
const { deleteTerm, foods, mergeTerms, renameTerm, renameText, termsWithCounts } = await import('./organize');
const { addHousehold, householdPreferences, reachOf, setHouseholdPreferences } = await import('./households');
const { getRecipe, saveRecipe } = await import('./recipes');
const { cookbook, saveCookbook } = await import('./cookbooks');
const { addMealRule, mealRules } = await import('./mealplan');
const { kitchenTools, setKitchenTools } = await import('./pantry');
const { foodRecord, renameLabel, saveFood } = await import('./foods');

const term = (kind: string, name: string) => {
	const id = uid();
	run('INSERT INTO terms (id, kind, name, slug) VALUES (?,?,?,?)', id, kind, name, name.toLowerCase());
	return id;
};
const rule = { day: null, meal: null, categories: [], tags: [], foods: [], excludeFoods: [], households: [] };

beforeEach(() => {
	for (const t of ['terms', 'cookbooks', 'meal_rules']) run(`DELETE FROM ${t}`);
});

describe('renaming and merging what cookbooks and rules pick by', () => {
	it('a renamed tag keeps its cookbooks and rules', () => {
		const id = term('tag', 'Quick');
		const slug = saveCookbook({ name: 'Fast', description: '', filter: { tags: ['quick', 'easy'], categories: ['quick'], maxMinutes: 30 } });
		addMealRule('home', { ...rule, tags: ['quick'], categories: ['quick'] });
		renameTerm(id, 'Weeknight dinners');
		// The category of the same name is another thing and stays.
		expect(cookbook(slug)!.filter).toEqual({ tags: ['weeknight-dinners', 'easy'], categories: ['quick'], maxMinutes: 30 });
		expect(mealRules('home')[0]).toMatchObject({ tags: ['weeknight-dinners'], categories: ['quick'] });
	});

	it('a merge points them at the term that stays, once', () => {
		const from = term('category', 'Soups');
		const into = term('category', 'Soup');
		const slug = saveCookbook({ name: 'Bowls', description: '', filter: { categories: ['soup', 'soups'] } });
		addMealRule('home', { ...rule, categories: ['soups'] });
		mergeTerms(from, into);
		expect(cookbook(slug)!.filter.categories).toEqual(['soup']);
		expect(mealRules('home')[0].categories).toEqual(['soup']);
	});

	it('renaming onto another name merges, references included', () => {
		const id = term('tag', 'Veggie');
		const other = term('tag', 'Vegetarian');
		const slug = saveCookbook({ name: 'Green', description: '', filter: { tags: ['veggie'] } });
		renameTerm(id, 'Vegetarian');
		expect(cookbook(slug)!.filter.tags).toEqual(['vegetarian']);
		expect(get('SELECT id FROM terms WHERE id = ?', id)).toBeUndefined();
		expect(get('SELECT name FROM terms WHERE id = ?', other)).toEqual({ name: 'Vegetarian' });
	});

	it('a renamed tool stays owned', () => {
		const id = term('tool', 'Wok');
		setKitchenTools('home', { owned: ['wok', 'oven'], hideMissing: true });
		const slug = saveCookbook({ name: 'Stir', description: '', filter: { tools: ['wok'] } });
		renameTerm(id, 'Carbon wok');
		expect(kitchenTools('home')).toMatchObject({ owned: ['carbon-wok', 'oven'], hideMissing: true });
		expect(cookbook(slug)!.filter.tools).toEqual(['carbon-wok']);
	});

	it('a renamed food keeps the rules that name it, by any of its spellings', () => {
		saveFood('aubergine', { aliases: 'eggplant' });
		addMealRule('home', { ...rule, foods: ['Eggplant', 'rice'], excludeFoods: ['aubergine'] });
		renameText('food', 'aubergine', 'melanzane');
		expect(mealRules('home')[0]).toMatchObject({ foods: ['melanzane', 'rice'], excludeFoods: ['melanzane'] });
	});
});

describe('what people beyond a household’s library keep', () => {
	const member = { isAdmin: false, householdId: 'home' };
	const away = addHousehold('Away');
	setHouseholdPreferences(away, { ...householdPreferences(away), separateLibrary: true });
	const add = (name: string, householdId: string) =>
		saveRecipe({ name, ingredients: [{ quantity: 1, unit: 'bunch', food: 'leek' }], steps: [], tags: ['Quick'] }, { householdId }).id;
	const tagsOf = (id: string) => getRecipe(id)!.tags;
	const lineOf = (id: string) => getRecipe(id)!.ingredients[0];
	const tagId = (slug: string) => get<{ id: string }>("SELECT id FROM terms WHERE kind = 'tag' AND slug = ?", slug)?.id;
	let ours = '';
	let theirs = '';
	beforeEach(() => {
		run('DELETE FROM recipes');
		run('DELETE FROM foods');
		ours = add('Ours', 'home');
		theirs = add('Theirs', away);
	});

	it('reaches everything only for admins, or where nobody keeps a separate library', () => {
		expect(reachOf({ isAdmin: true, householdId: 'home' })).toBeNull();
		expect(reachOf(member)).toEqual({ households: ['home'], unowned: true });
		expect(reachOf({ isAdmin: false, householdId: away })).toEqual({ households: [away], unowned: false });
	});

	it('tags', () => {
		addMealRule(away, { ...rule, tags: ['quick'] });
		renameTerm(tagId('quick')!, 'Fast', reachOf(member));
		expect([tagsOf(ours), tagsOf(theirs)]).toEqual([['Fast'], ['Quick']]);
		expect(mealRules(away)[0].tags).toEqual(['quick']);
		expect(termsWithCounts('tag', reachOf(member)).map((t) => [t.name, t.count])).toEqual([['Fast', 1]]);
		// Neither merging into theirs nor deleting it changes what they have.
		mergeTerms(tagId('fast')!, tagId('quick')!, reachOf(member));
		expect(tagsOf(ours)).toEqual(['Quick']);
		deleteTerm(tagId('quick')!, reachOf(member));
		expect([tagsOf(ours), tagsOf(theirs)]).toEqual([[], ['Quick']]);
		// An admin's changes go everywhere.
		deleteTerm(tagId('quick')!, reachOf({ isAdmin: true, householdId: 'home' }));
		expect(tagsOf(theirs)).toEqual([]);
	});

	it('foods, units and aisles', () => {
		saveFood('leek', { plural: 'leeks', label: 'Greens' });
		const item = (householdId: string) => {
			const [list, id] = [uid(), uid()];
			run('INSERT INTO shopping_lists (id, name, household_id) VALUES (?, ?, ?)', list, 'L', householdId);
			run('INSERT INTO shopping_items (id, list_id, food, aisle) VALUES (?, ?, ?, ?)', id, list, 'leek', 'Greens');
			return () => get<{ food: string; aisle: string }>('SELECT food, aisle FROM shopping_items WHERE id = ?', id);
		};
		const [mine, other] = [item('home'), item(away)];
		renameText('food', 'leek', 'poireau', reachOf(member));
		renameText('unit', 'bunch', '', reachOf(member));
		renameLabel('Greens', 'Veg', reachOf(member));
		expect(lineOf(ours)).toMatchObject({ food: 'poireau', unit: null });
		expect(lineOf(theirs)).toMatchObject({ food: 'leek', unit: 'bunch' });
		expect(mine()).toEqual({ food: 'poireau', aisle: 'Veg' });
		expect(other()).toEqual({ food: 'leek', aisle: 'Greens' });
		// Both names have the record's details.
		expect([foodRecord('leeks')?.name, foodRecord('poireau')?.plural]).toEqual(['leek', 'leeks']);
		expect(foods({ reach: reachOf(member) }).items.map((f) => [f.name, f.recipes])).toEqual([['leek', 0], ['poireau', 1]]);
	});
});
