import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { createUser } = await import('./auth');
const recipes = await import('./recipes');
const plan = await import('./mealplan');
const foods = await import('./foods');
const { planFigures } = await import('./week-figures');
const { householdPreferences, setHouseholdPreferences } = await import('./households');
const page = await import('../../routes/(app)/plan/+page.server');

const cook = createUser('cook@x.test', 'Cook', 'password1', false, 'home');
foods.saveFood('rice', { price: { amount: 2, quantity: 1000, unit: 'g' }, per100g: { calories: 350, protein: 7 } });
const rice = recipes.saveRecipe({ name: 'Rice', servings: 4, ingredients: [{ quantity: 400, unit: 'g', food: 'rice' }], steps: [] }, { userId: cook });
const stew = recipes.saveRecipe({ name: 'Stew', servings: 4, ingredients: [{ quantity: 1, unit: 'kg', food: 'mystery' }], steps: [] }, { userId: cook });
const locals = { user: { id: cook, householdId: 'home' }, locale: 'en' };
const act = (name: 'edit' | 'copy', fields: Record<string, string>) =>
	(page.actions[name] as (e: never) => Promise<unknown>)({ locals, request: new Request('http://x.test/', { method: 'POST', body: new URLSearchParams(fields) }) } as never);
const load = (query = '') => page.load({ locals, url: new URL(`http://x.test/plan${query}`) } as never) as { start: string; firstDay: number };

describe('the first day of the week', () => {
	it('is Monday unless the household says otherwise', () => {
		expect(['2026-12-28', '2026-12-31', '2027-01-03'].map((d) => plan.weekStart(d, 1))).toEqual(['2026-12-28', '2026-12-28', '2026-12-28']);
		expect(['2026-12-27', '2027-01-02'].map((d) => plan.weekStart(d, 0))).toEqual(['2026-12-27', '2026-12-27']);
		expect(plan.weekStart('2026-12-25', 6)).toBe('2026-12-19');
		expect(load('?week=2026-12-31').start).toBe('2026-12-28');
		setHouseholdPreferences('home', { ...householdPreferences('home'), weekStart: 0 });
		expect(load('?week=2026-12-31')).toMatchObject({ start: '2026-12-27', firstDay: 0 });
		setHouseholdPreferences('home', { ...householdPreferences('home'), weekStart: 9 });
		expect(householdPreferences('home').weekStart).toBe(1);
	});
});

describe('a planned meal', () => {
	it('changes its servings, meal and note', async () => {
		const id = plan.addMeal('home', cook, { date: '2026-03-02', meal: 'dinner', recipeId: rice.id });
		await act('edit', { id, meal: 'lunch', per: '4', amountWas: '4', amount: '6', note: ' For friends ' });
		expect(plan.plannedMeal('home', id)).toMatchObject({ meal: 'lunch', scale: 1.5, note: 'For friends', servings: 4 });
		// Saved with the amount untouched, the scale isn't rounded to what the box shows.
		plan.updateMeal('home', id, { scale: 1 / 3 });
		await act('edit', { id, meal: 'lunch', per: '4', amountWas: '1.33', amount: '1.33', note: '' });
		expect(plan.plannedMeal('home', id)).toMatchObject({ scale: 0.3333, note: '' });
		expect(plan.updateMeal('away', id, { note: 'x' })).toBe(false);
		plan.removeMeal('home', id);
	});
	it('keeps its title when it’s sent empty', () => {
		const id = plan.addMeal('home', cook, { date: '2026-03-02', meal: 'dinner', title: 'Leftovers' });
		plan.updateMeal('home', id, { title: ' ' });
		expect(plan.plannedMeal('home', id)!.title).toBe('Leftovers');
		plan.updateMeal('home', id, { title: 'Pizza out' });
		expect(plan.plannedMeal('home', id)!.title).toBe('Pizza out');
		plan.removeMeal('home', id);
	});
});

describe('copying last week', () => {
	it('plans the same meals on the same days, once', async () => {
		plan.addMeal('home', cook, { date: '2026-03-23', meal: 'dinner', recipeId: rice.id, scale: 2, note: 'Big pot' });
		plan.addMeal('home', cook, { date: '2026-03-29', meal: 'lunch', title: 'Leftovers' });
		plan.addMeal('home', cook, { date: '2026-04-05', meal: 'lunch', title: 'Leftovers' });
		expect(await act('copy', { start: '2026-03-30' })).toEqual({ copied: 1 });
		expect(plan.planEntries('home', '2026-03-30', '2026-04-05').map((m) => [m.date, m.meal, m.name ?? m.title, m.scale, m.note])).toEqual([
			['2026-03-30', 'dinner', 'Rice', 2, 'Big pot'], ['2026-04-05', 'lunch', 'Leftovers', 1, '']
		]);
		expect(await act('copy', { start: '2026-03-30' })).toEqual({ copied: 0 });
	});
});

describe('the plan in numbers', () => {
	it('adds up what is known, and says of how much', () => {
		const day = (date: string, recipeId: string, scale = 1) => plan.addMeal('home', cook, { date, meal: 'dinner', recipeId, scale });
		day('2026-06-01', rice.id);
		day('2026-06-01', rice.id, 2);
		day('2026-06-02', rice.id);
		day('2026-06-03', stew.id);
		plan.addMeal('home', cook, { date: '2026-06-04', meal: 'dinner', title: 'Out' });
		const f = planFigures(plan.planEntries('home', '2026-06-01', '2026-06-07'));
		expect(f.meals).toBe(4);
		expect(f.cost).toEqual({ total: expect.closeTo(3.2), meals: 3 });
		// A serving has 350 kcal: two on one day and one on another, however much was cooked.
		expect(f.nutrition).toMatchObject({ meals: 3, perDay: { calories: expect.closeTo(525), protein: expect.closeTo(10.5) } });
		expect(planFigures([])).toEqual({ meals: 0, cost: null, nutrition: null });
	});
});
