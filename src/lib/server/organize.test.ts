import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run, uid } = await import('./db');
const { mergeTerms, renameTerm, renameText } = await import('./organize');
const { cookbook, saveCookbook } = await import('./cookbooks');
const { addMealRule, mealRules } = await import('./mealplan');
const { kitchenTools, setKitchenTools } = await import('./pantry');
const { saveFood } = await import('./foods');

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
