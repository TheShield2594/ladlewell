import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { mealieApi, mealieBackup, normalizeMealieIngredients, normalizeMealieRecipe, isMealieBackup, mealieExport } from '../mealie';
import { unzip } from '../zip';
import { isFailure, type ImportedRecipe } from '../types';

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1]);

const apiRecipe = {
	id: 'b1d3e0f2-1111-4c2a-9f00-000000000001',
	slug: 'filet-mignon-sous-vide',
	name: 'Filet mignon sous vide',
	description: 'Tender edge to edge.',
	image: 'abc1',
	recipeServings: 2,
	recipeYieldQuantity: 0,
	recipeYield: '',
	totalTime: '1 hour 45 minutes',
	prepTime: '15 minutes',
	performTime: 'PT1H30M',
	orgURL: 'https://example.com/filet',
	recipeCategory: [{ id: 'c1', name: 'Dinner', slug: 'dinner' }],
	tags: [{ id: 't1', name: 'Sous vide', slug: 'sous-vide' }],
	tools: [{ id: 'x1', name: 'Immersion circulator', slug: 'immersion-circulator' }],
	recipeIngredient: [
		{ quantity: 1, unit: null, food: { name: 'beef filet mignon' }, note: '', title: 'Steak', originalText: '1 beef filet mignon' },
		{ quantity: 0, unit: null, food: { name: 'salt' }, note: 'to taste', title: '' },
		{ quantity: 1, unit: null, food: null, note: '2 cloves garlic, crushed', title: '' },
		{ quantity: 200, unit: { name: 'milliliter', abbreviation: 'ml', useAbbreviation: true }, food: { name: 'cream', pluralName: 'creams' }, note: '', title: 'Sauce' }
	],
	recipeInstructions: [
		{ id: 's1', title: '', summary: '', text: 'Season and bag the steak.', ingredientReferences: [] },
		{ id: 's2', title: '', summary: '', text: 'Cook at 54°C for 1 hour 30 minutes.', ingredientReferences: [] },
		{ id: 's3', title: 'Finish', summary: '', text: 'Sear 45 seconds a side.', ingredientReferences: [] }
	],
	nutrition: { calories: '540', proteinContent: '48 g', fatContent: null },
	notes: [{ title: 'Tip', text: 'Pat it very dry before searing.' }],
	settings: { disableAmount: false },
	dateAdded: '2025-03-01',
	rating: 4
};

describe('ingredients Mealie never split', () => {
	const read = (i: object, disableAmount = false) => normalizeMealieIngredients([{ unit: null, food: null, ...i }], disableAmount)[0];
	it('keeps an amount entered beside the note', () => {
		expect(read({ quantity: 2, note: 'eggs' })).toMatchObject({ quantity: 2, food: 'eggs' });
		expect(read({ quantity: 0.5, note: 'cup milk' })).toMatchObject({ quantity: 0.5, unit: 'cup', food: 'milk' });
		expect(read({ quantity: 2, note: '2 eggs' })).toMatchObject({ quantity: 2, food: 'eggs' });
		expect(read({ quantity: 2, note: '400 g cans tomatoes' })).toMatchObject({ quantity: 2, unit: null, food: '400 g cans tomatoes' });
	});
	it('but not the 1 Mealie fills in, or any when the recipe hides amounts', () => {
		expect(read({ quantity: 1, note: '2 cloves garlic' })).toMatchObject({ quantity: 2, unit: 'cloves', food: 'garlic' });
		expect(read({ quantity: 1, note: 'Salt to taste' }).quantity ?? null).toBeNull();
		expect(read({ quantity: 3, note: 'eggs' }, true).quantity ?? null).toBeNull();
	});
});

describe('normalizeMealieRecipe', () => {
	const d = normalizeMealieRecipe(apiRecipe);
	it('maps core fields and times', () => {
		expect(d.name).toBe('Filet mignon sous vide');
		expect(d.prepMinutes).toBe(15);
		expect(d.cookMinutes).toBe(90);
		expect(d.totalMinutes).toBe(105);
		expect(d.servings).toBe(2);
		expect(d.sourceUrl).toBe('https://example.com/filet');
		expect(d.categories).toEqual(['Dinner']);
		expect(d.tags).toEqual(['Sous vide']);
		expect(d.tools).toEqual(['Immersion circulator']);
		expect(d.nutrition).toEqual({ calories: '540', protein: '48 g' });
		expect(d.notes).toEqual([{ title: 'Tip', text: 'Pat it very dry before searing.' }]);
	});
	it('keeps parsed ingredients, sections carry forward, and re-parses unparsed lines', () => {
		expect(d.ingredients[0]).toMatchObject({ section: 'Steak', quantity: 1, food: 'beef filet mignon' });
		expect(d.ingredients[1]).toMatchObject({ section: 'Steak', quantity: null, food: 'salt', note: 'to taste' });
		expect(d.ingredients[2]).toMatchObject({ section: 'Steak', quantity: 2, unit: 'cloves', food: 'garlic', note: 'crushed' });
		expect(d.ingredients[3]).toMatchObject({ section: 'Sauce', quantity: 200, unit: 'ml', food: 'creams' });
	});
	it('finds timers in steps and carries step sections', () => {
		expect(d.steps[1].timerSeconds).toBe(5400);
		expect(d.steps[2]).toMatchObject({ section: 'Finish', timerSeconds: 45 });
		expect(d.steps[0].section).toBeNull();
	});
	it('reads snake_case dumps too', () => {
		const s = normalizeMealieRecipe({ name: 'Soup', recipe_servings: 4, perform_time: '20 min', org_url: 'https://x.y', recipe_ingredient: [{ note: '1 onion' }], recipe_instructions: [{ text: 'Boil.' }] });
		expect(s).toMatchObject({ servings: 4, cookMinutes: 20, sourceUrl: 'https://x.y' });
		expect(s.ingredients[0]).toMatchObject({ quantity: 1, food: 'onion' });
	});
	it('uses yield quantity and text', () => {
		const s = normalizeMealieRecipe({ name: 'Cookies', recipeYieldQuantity: 24, recipeYield: 'cookies', recipeIngredient: [] });
		expect(s.yieldText).toBe('24 cookies');
		expect(s.servings).toBe(24);
	});
});

describe('Mealie live API', () => {
	function fakeMealie() {
		const calls: string[] = [];
		const routes: Record<string, unknown> = {
			'/api/app/about': { version: 'v3.31.0' },
			'/api/users/self': { id: 'u1', email: 'me@example.com' },
			'/api/recipes': { page: 1, per_page: 200, total: 1, total_pages: 1, items: [{ id: apiRecipe.id, slug: apiRecipe.slug, name: apiRecipe.name }] },
			[`/api/recipes/${apiRecipe.slug}`]: apiRecipe,
			'/api/users/self/ratings': { ratings: [{ recipeId: apiRecipe.id, rating: 5, isFavorite: true }] },
			'/api/recipes/timeline/events': { items: [
				{ recipeId: apiRecipe.id, subject: 'Recipe created', eventType: 'system', timestamp: '2025-03-01T10:00:00' },
				{ recipeId: apiRecipe.id, subject: 'Made it', eventMessage: 'Perfect at 54', eventType: 'info', timestamp: '2025-04-01T19:00:00' }
			], total_pages: 1 },
			'/api/comments': { items: [{ recipeId: apiRecipe.id, text: 'So good', createdAt: '2025-04-02T08:00:00', user: { fullName: 'Sam' } }], total_pages: 1 },
			'/api/households/mealplans': { items: [{ date: '2025-05-05', entryType: 'dinner', title: '', text: '', recipeId: apiRecipe.id, recipeScale: 2 }, { date: '2025-05-06', entryType: 'brunch', title: 'Leftovers', text: '' }], total_pages: 1 },
			'/api/households/shopping/lists': { items: [{ id: 'l1', name: 'Groceries' }], total_pages: 1 },
			'/api/households/shopping/lists/l1': { name: 'Groceries', listItems: [
				{ quantity: 2, unit: null, food: { name: 'lemon', pluralName: 'lemons' }, note: '', checked: false, label: { name: 'Produce' }, position: 1 },
				{ quantity: 1, unit: null, food: null, note: 'Paper towels', checked: true, position: 0 }
			] },
			'/api/households/pantry': { items: [{ food: { name: 'rice' }, unit: { name: 'gram' }, quantity: 500, minimumQuantity: 200, location: 'Pantry', expiresOn: '2026-01-01' }], total_pages: 1 },
			[`/api/media/recipes/${apiRecipe.id}/images/original.webp`]: JPG
		};
		const fetchImpl = (async (input: string, init?: RequestInit) => {
			const u = new URL(input);
			calls.push(u.pathname + u.search);
			expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
			const body = routes[u.pathname];
			if (body === undefined) return new Response('nope', { status: 404 });
			if (body instanceof Uint8Array) return new Response(body as unknown as BodyInit);
			return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
		}) as typeof fetch;
		return { fetchImpl, calls };
	}

	it('pulls recipes with ratings, journal, image, and extras', async () => {
		const { fetchImpl } = fakeMealie();
		const b = await mealieApi({ baseUrl: 'https://mealie.test/', token: 'tok', fetchImpl });
		const items: ImportedRecipe[] = [];
		for await (const r of b.recipes) if (!isFailure(r)) items.push(r);
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({ externalId: apiRecipe.id, slug: apiRecipe.slug, rating: 5, favorite: true });
		expect(items[0].journal).toEqual([
			{ kind: 'made', subject: 'Made it', body: 'Perfect at 54', at: '2025-04-01T19:00:00' },
			{ kind: 'comment', subject: 'Sam', body: 'So good', at: '2025-04-02T08:00:00' }
		]);
		const img = await (items[0].image as () => Promise<Uint8Array>)();
		expect(img[0]).toBe(0xff);
		const ex = await b.extras!();
		expect(ex.mealPlan).toEqual([
			{ date: '2025-05-05', meal: 'dinner', recipeExternalId: apiRecipe.id, title: '', note: '', scale: 2 },
			{ date: '2025-05-06', meal: 'dinner', recipeExternalId: null, title: 'Leftovers', note: '', scale: 1 }
		]);
		expect(ex.shoppingLists![0].items).toEqual([
			{ quantity: null, unit: null, food: 'Paper towels', note: null, checked: true, aisle: null },
			{ quantity: 2, unit: null, food: 'lemons', note: null, checked: false, aisle: 'Produce' }
		]);
		expect(ex.pantry![0]).toMatchObject({ food: 'rice', quantity: 500, unit: 'gram', minimumQuantity: 200, location: 'Pantry' });
	});

	it('finds plans and lists on Mealie 1, where they belong to groups', async () => {
		const { fetchImpl } = fakeMealie();
		// Mealie 1 answers addresses it doesn't know with its web page.
		const f = (async (u: string, i: RequestInit) =>
			u.includes('/api/households/') ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }) : fetchImpl(u.replace('/api/groups/', '/api/households/'), i)) as typeof fetch;
		const b = await mealieApi({ baseUrl: 'https://mealie.test', token: 'tok', fetchImpl: f });
		const ex = await b.extras!();
		expect(ex.mealPlan).toHaveLength(2);
		expect(ex.shoppingLists![0]).toMatchObject({ name: 'Groceries' });
		expect(ex.shoppingLists![0].items).toHaveLength(2);
		expect(b.warnings!.filter((w) => /^(Meal plans|Shopping lists)/.test(w))).toEqual([]);
	});

	it('goes through the outbound guard', async () => {
		await expect(mealieApi({ baseUrl: 'http://169.254.169.254', token: 'tok' })).rejects.toThrow(/won’t send requests/);
	});

	it('takes only a front page for an address, and this machine only when allowed', async () => {
		for (const baseUrl of ['http://m.test/x?y=', 'http://m.test/x#']) await expect(mealieApi({ baseUrl, token: 'tok' })).rejects.toThrow('front page');
		await expect(mealieApi({ baseUrl: 'http://127.0.0.1:9', token: 'tok' })).rejects.toThrow(/won’t send requests/);
		await expect(mealieApi({ baseUrl: 'http://127.0.0.1:9', token: 'tok', loopback: true })).rejects.toThrow(/ECONNREFUSED/);
	});

	it('stops when there’s no end to it', async () => {
		const page = JSON.stringify({ items: Array.from({ length: 100_000 }, () => 0), total_pages: 1e9 });
		let asked = 0;
		const fetchImpl = (async () => (asked++, new Response(page))) as unknown as typeof fetch;
		await expect(mealieApi({ baseUrl: 'https://m.test', token: 'tok', fetchImpl })).rejects.toThrow('more than');
		expect(asked).toBeLessThan(12);
	});

	it('gives a clear error for a bad token', async () => {
		const fetchImpl = (async () => new Response('', { status: 401 })) as unknown as typeof fetch;
		await expect(mealieApi({ baseUrl: 'https://m.test', token: 'tok', fetchImpl })).rejects.toThrow(/API token/);
	});

	it('survives a Mealie without the pantry endpoint (upstream)', async () => {
		const { fetchImpl } = fakeMealie();
		const f = (async (u: string, i: RequestInit) => (u.includes('/pantry') ? new Response('', { status: 404 }) : fetchImpl(u, i))) as typeof fetch;
		const b = await mealieApi({ baseUrl: 'https://mealie.test', token: 'tok', fetchImpl: f });
		const ex = await b.extras!();
		expect(ex.pantry).toEqual([]);
		expect(b.warnings!.some((w) => w.startsWith('Pantry'))).toBe(true);
	});
});

describe('Mealie backup zip', () => {
	const rid = 'b1d3e0f211114c2a9f00000000000001'; // sqlite stores GUIDs without dashes
	const db = {
		alembic_version: [{ version_num: 'abc123' }],
		users: [{ id: 'u1', email: 'me@example.com', full_name: 'Me' }, { id: 'u2', email: 'them@example.com', full_name: 'Them' }],
		recipes: [{ id: rid, slug: 'filet', name: 'Filet', description: '', recipe_servings: 2, perform_time: '90 minutes', org_url: null, date_added: '2025-01-01' }],
		ingredient_units: [{ id: 'un1', name: 'tablespoon', abbreviation: 'tbsp', use_abbreviation: false }],
		ingredient_foods: [{ id: 'f1', name: 'butter' }, { id: 'f2', name: 'rice' }],
		recipes_ingredients: [
			{ recipe_id: rid, position: 1, quantity: 2, unit_id: 'un1', food_id: 'f1', note: 'cold', title: null },
			{ recipe_id: rid, position: 0, quantity: 1, note: '1 shallot, minced', title: 'Base' }
		],
		recipe_instructions: [{ recipe_id: rid, position: 0, text: 'Melt butter for 2 minutes.', duration_seconds: null }],
		notes: [], recipe_nutrition: [{ recipe_id: rid, calories: '300' }], recipe_settings: [{ recipe_id: rid, disable_amount: false }],
		tags: [{ id: 't1', name: 'Quick' }], recipes_to_tags: [{ recipe_id: rid, tag_id: 't1' }],
		categories: [], recipes_to_categories: [], tools: [], recipes_to_tools: [],
		users_to_recipes: [{ user_id: 'u1', recipe_id: rid, rating: 4, is_favorite: true }, { user_id: 'u2', recipe_id: rid, rating: 2, is_favorite: false }],
		recipe_timeline_events: [{ recipe_id: rid, subject: 'Made it', message: '', event_type: 'info', timestamp: '2025-02-02T18:00:00' }],
		recipe_comments: [], group_meal_plans: [{ date: '2025-05-05', entry_type: 'lunch', title: '', text: '', recipe_id: rid, recipe_scale: 1 }],
		shopping_lists: [{ id: 'l1', name: 'Shop' }], shopping_list_items: [{ shopping_list_id: 'l1', position: 0, checked: false, quantity: 1, food_id: 'f2', note: '' }],
		multi_purpose_labels: [], household_pantry_items: [{ food_id: 'f2', quantity: 1, unit_id: null, location: 'Cupboard' }]
	};
	const zip = zipSync({
		'database.json': strToU8(JSON.stringify(db)),
		'data/recipes/b1d3e0f2-1111-4c2a-9f00-000000000001/images/original.webp': JPG,
		'data/recipes/b1d3e0f2-1111-4c2a-9f00-000000000001/images/min-original.webp': JPG
	});

	it('is detected and rebuilt into full recipes', async () => {
		const files = unzip(zip);
		expect(isMealieBackup(files)).toBe(true);
		const b = mealieBackup(files, { preferUserEmail: 'me@example.com' });
		const [r] = [...(b.recipes as Iterable<any>)];
		expect(r.draft.ingredients).toEqual([
			expect.objectContaining({ section: 'Base', quantity: 1, food: 'shallot', note: 'minced' }),
			expect.objectContaining({ section: 'Base', quantity: 2, unit: 'tablespoon', food: 'butter', note: 'cold' })
		]);
		expect(r.draft.steps[0].timerSeconds).toBe(120);
		expect(r.draft.tags).toEqual(['Quick']);
		expect(r.draft.nutrition).toEqual({ calories: '300' });
		expect(r.rating).toBe(4);
		expect(r.favorite).toBe(true);
		expect(r.image).toBeInstanceOf(Uint8Array);
		expect(r.journal[0]).toMatchObject({ kind: 'made' });
		const ex = await b.extras!();
		expect(ex.mealPlan![0]).toMatchObject({ meal: 'lunch', recipeExternalId: rid });
		expect(ex.shoppingLists![0].items[0]).toMatchObject({ food: 'rice', quantity: 1 });
		expect(ex.pantry![0]).toMatchObject({ food: 'rice', location: 'Cupboard' });
	});

	it('falls back to the most active rater when emails differ', () => {
		const b = mealieBackup(unzip(zip), { preferUserEmail: 'nobody@example.com' });
		expect(b.warnings!.join(' ')).toMatch(/me@example.com|them@example.com/);
	});
});

describe('Mealie recipe export zip', () => {
	it('reads recipes/<slug>/<slug>.json with images', () => {
		const files = unzip(zipSync({
			'recipes/filet/filet.json': strToU8(JSON.stringify(apiRecipe)),
			'recipes/filet/images/original.webp': JPG
		}));
		const [r] = [...(mealieExport(files).recipes as Iterable<any>)];
		expect(r.draft.name).toBe('Filet mignon sous vide');
		expect(r.image).toBeInstanceOf(Uint8Array);
	});
});

describe('Mealie step ↔ ingredient links', () => {
	it('maps ingredientReferences to ingredient indexes', () => {
		const d = normalizeMealieRecipe({
			name: 'Linked',
			recipeIngredient: [
				{ referenceId: 'aaaa-1', note: '2 eggs' },
				{ referenceId: 'aaaa-2', note: '100 g flour' },
				{ referenceId: 'aaaa-3', note: '1 cup milk' }
			],
			recipeInstructions: [
				{ text: 'Whisk eggs and milk.', ingredientReferences: [{ referenceId: 'AAAA1' }, { referenceId: 'aaaa-3' }] },
				{ text: 'Fold in flour.', ingredientReferences: [{ referenceId: 'aaaa-2' }, { referenceId: 'missing' }] },
				{ text: 'Rest.', ingredientReferences: [] }
			]
		});
		expect(d.steps.map((s) => s.ingredients)).toEqual([[0, 2], [1], undefined]);
	});
});

describe('Mealie substitutions', () => {
	it('maps line and food substitutions from the API shape', () => {
		const d = normalizeMealieRecipe({
			name: 'Tzatziki',
			recipeIngredient: [
				{
					quantity: 1, unit: { name: 'cup' }, food: { name: 'sour cream', substitutions: [{ substituteFood: { name: 'crème fraîche' }, position: 1 }, { substituteFood: { name: 'Greek yogurt' }, position: 0 }] },
					note: '', substitutions: [{ substituteFood: { name: 'skyr' }, note: 'thinned with milk' }, { note: 'quark' }]
				},
				{ quantity: 1, food: null, note: '1 cucumber', substitutions: [{ substituteFood: { name: 'zucchini' } }] }
			],
			recipeInstructions: []
		});
		expect(d.ingredients[0].substitutes).toEqual(['skyr (thinned with milk)', 'quark']);
		expect(d.ingredients[0].foodSubstitutes).toEqual(['Greek yogurt', 'crème fraîche']);
		expect(d.ingredients[1].substitutes).toEqual(['zucchini']);
	});

	it('maps substitutions from a backup', () => {
		const db = {
			recipes: [{ id: 'r1', slug: 'tz', name: 'Tzatziki' }],
			ingredient_foods: [{ id: 'f1', name: 'sour cream' }, { id: 'f2', name: 'Greek yogurt' }, { id: 'f3', name: 'skyr' }],
			recipes_ingredients: [{ id: 7, recipe_id: 'r1', position: 0, quantity: 1, food_id: 'f1', note: '' }],
			recipes_ingredients_substitutions: [{ id: 'a', ingredient_id: 7, substitute_food_id: 'f3', note: null, position: 0 }],
			ingredient_foods_substitutions: [{ id: 'b', food_id: 'f1', substitute_food_id: 'f2', note: null, position: 0 }]
		};
		const bundle = mealieBackup(unzip(zipSync({ 'database.json': strToU8(JSON.stringify(db)) })));
		const [r] = [...(bundle.recipes as Iterable<{ draft: { ingredients: { substitutes?: string[]; foodSubstitutes?: string[] }[] } }>)];
		expect(r.draft.ingredients[0].substitutes).toEqual(['skyr']);
		expect(r.draft.ingredients[0].foodSubstitutes).toEqual(['Greek yogurt']);
	});
});

describe('Mealie extras', () => {
	it('keeps extras from the API as text', () => {
		const d = normalizeMealieRecipe({ name: 'Stew', recipeIngredient: [], extras: { 'Wine pairing': 'Rioja', servings_note: 4, '': 'dropped' } });
		expect(d.extras).toEqual({ 'Wine pairing': 'Rioja', servings_note: '4' });
	});
	it('reads api_extras rows from a backup', () => {
		const db = {
			recipes: [{ id: 'r1', slug: 'stew', name: 'Stew' }],
			api_extras: [{ id: 1, key_name: 'Wine pairing', value: 'Rioja', recipee_id: 'r1' }, { id: 2, key_name: 'Other', value: 'x', recipee_id: 'r2' }]
		};
		const [r] = [...(mealieBackup(unzip(zipSync({ 'database.json': strToU8(JSON.stringify(db)) }))).recipes as Iterable<any>)];
		expect(r.draft.extras).toEqual({ 'Wine pairing': 'Rioja' });
	});
	it('leaves extras out when there are none', () => {
		expect(normalizeMealieRecipe({ name: 'Stew', recipeIngredient: [], extras: {} }).extras).toBeUndefined();
	});
});
