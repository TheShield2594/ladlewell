// Builds a small Mealie-format admin backup (database.json + data/recipes/<id>/images/original.*)
// so the Mealie importer can be tried without a Mealie server:  node scripts/make-demo-mealie-backup.mjs out.zip
import { zipSync, strToU8 } from 'fflate';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const out = process.argv[2] ?? 'mealie_demo_backup.zip';
const dir = new URL('./demo/', import.meta.url);
const hex = () => randomUUID().replace(/-/g, '');
const dashed = (h) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
const today = new Date();
const day = (n) => new Date(today.getTime() + n * 86400000).toISOString().slice(0, 10);

const user = { id: hex(), email: 'cook@example.com', full_name: 'Demo Cook', username: 'cook' };
const units = Object.fromEntries(['gram', 'tablespoon', 'teaspoon', 'milliliter', 'clove', 'cup'].map((n) => [n, { id: hex(), name: n, abbreviation: { gram: 'g', tablespoon: 'tbsp', teaspoon: 'tsp', milliliter: 'ml', clove: 'clove', cup: 'cup' }[n], use_abbreviation: n === 'gram' || n === 'milliliter' }]));
const foods = {};
const food = (n) => (foods[n] ??= { id: hex(), name: n });
const tags = {}, cats = {};
const term = (bag, n) => (bag[n] ??= { id: hex(), name: n, slug: n.toLowerCase().replace(/\W+/g, '-') });

const recipes = [
	{
		name: 'Filet mignon sous vide', image: 'filet.jpg', servings: 2, prep: '15 minutes', perform: '1 hour 30 minutes', total: '1 hour 45 minutes',
		description: 'Filet mignon is one of the most beautiful and tender beef steaks. Cooked sous vide, it is juicy and soft with perfect doneness from edge to edge.',
		cats: ['Dinner'], tags: ['Sous vide', 'Date night'],
		ing: [['Steak', 1, null, 'beef filet mignon', ''], [null, 0, null, 'salt', 'to taste'], [null, 0, null, 'black pepper', 'to taste'], [null, 2, 'clove', 'garlic', 'crushed'], [null, 2, null, 'rosemary sprigs', ''],
			['Potatoes', 500, 'gram', 'baby potatoes', 'halved'], [null, 2, 'tablespoon', 'olive oil', ''], [null, 'raw', '30 g butter'], ],
		steps: [['', 'Heat the water bath to 54°C.'], ['', 'Season the steak, add garlic and rosemary, and vacuum seal the bag.'], ['', 'Cook in the water bath for 1 hour 30 minutes.'], ['', 'Meanwhile roast the potatoes with olive oil at 220°C for 35 minutes.'], ['Finish', 'Pat the steak very dry and sear in a smoking-hot pan with butter, 45 seconds a side.'], ['', 'Rest for 2 minutes, slice and serve.']],
		notes: [['Tip', 'Dry the steak thoroughly; a wet surface will not brown.']], rating: 5, fav: true
	},
	{
		name: 'Eggs Benedict with asparagus', image: 'eggs-asparagus.jpg', servings: 2, prep: '10 min', perform: '15 min', total: '25 min',
		description: 'Silky hollandaise, crisp bacon and spring asparagus on toasted sourdough.', cats: ['Breakfast'], tags: ['Brunch'],
		ing: [[null, 4, null, 'eggs', ''], [null, 2, null, 'sourdough slices', ''], [null, 4, null, 'bacon rashers', ''], [null, 8, null, 'asparagus spears', 'trimmed'], ['Hollandaise', 2, null, 'egg yolks', ''], [null, 120, 'gram', 'butter', 'melted'], [null, 1, 'tablespoon', 'lemon juice', '']],
		steps: [['', 'Fry the bacon until crisp.'], ['', 'Blanch the asparagus for 2 minutes.'], ['Hollandaise', 'Whisk the yolks and lemon over a bain-marie, then slowly stream in the butter.'], ['', 'Poach the eggs for 3 minutes.'], ['', 'Toast, stack and spoon over the sauce.']], rating: 4, fav: false
	},
	{
		name: 'Red lentil dal', image: 'dal.jpg', servings: 4, prep: 'PT10M', perform: 'PT30M', total: 'PT40M',
		description: 'A weeknight staple: creamy, warming and ready in forty minutes.', cats: ['Dinner'], tags: ['Vegan', 'Weeknight'],
		ing: [[null, 250, 'gram', 'red lentils', 'rinsed'], [null, 1, null, 'onion', 'diced'], [null, 3, 'clove', 'garlic', ''], [null, 1, 'tablespoon', 'ginger', 'grated'], [null, 2, 'teaspoon', 'cumin seeds', ''], [null, 1, 'teaspoon', 'turmeric', ''], [null, 400, 'milliliter', 'coconut milk', ''], [null, 'raw', 'Fresh coriander, to serve']],
		steps: [['', 'Fry the onion until soft, about 8 minutes.'], ['', 'Add garlic, ginger and spices and cook for 1 minute.'], ['', 'Add lentils, coconut milk and 600 ml water. Simmer for 25 minutes.'], ['', 'Season, swirl with yogurt and scatter with coriander.']], rating: 4, fav: true
	},
	{
		name: 'Shakshuka', image: 'shakshuka.jpg', servings: 3, prep: '10 minutes', perform: '25 minutes', total: '35 minutes',
		description: 'Eggs poached in a smoky tomato and pepper sauce, finished with feta.', cats: ['Breakfast', 'Dinner'], tags: ['Vegetarian', 'One pan'],
		ing: [[null, 2, 'tablespoon', 'olive oil', ''], [null, 1, null, 'red pepper', 'sliced'], [null, 1, null, 'onion', 'sliced'], [null, 2, 'clove', 'garlic', ''], [null, 1, 'teaspoon', 'smoked paprika', ''], [null, 800, 'gram', 'chopped tomatoes', ''], [null, 6, null, 'eggs', ''], [null, 80, 'gram', 'feta', 'crumbled']],
		steps: [['', 'Soften the pepper and onion in the oil for 10 minutes.'], ['', 'Add garlic and paprika, then the tomatoes. Simmer for 10 minutes.'], ['', 'Make wells, crack in the eggs, cover and cook for 6 minutes.'], ['', 'Top with feta and parsley.']], rating: 5, fav: false
	},
	{
		name: 'Lemon olive oil cake', image: null, servings: 8, prep: '15 minutes', perform: '45 minutes', total: '1 hour',
		description: 'Bright, tender and keeps for days.', cats: ['Dessert'], tags: ['Baking'],
		ing: [[null, 'raw', '200g plain flour'], [null, 'raw', '2 tsp baking powder'], [null, 'raw', '3 eggs'], [null, 'raw', '180g sugar'], [null, 'raw', '120 ml olive oil'], [null, 'raw', 'Zest and juice of 2 lemons']],
		steps: [['', 'Heat the oven to 180°C and line a 20 cm tin.'], ['', 'Whisk eggs and sugar until pale, about 3 minutes, then the oil and lemon.'], ['', 'Fold in the flour and baking powder and bake for 40 to 45 minutes.']], rating: null, fav: false
	}
];

const db = {
	alembic_version: [{ version_num: 'demo' }], users: [user], groups: [{ id: hex(), name: 'Home' }],
	recipes: [], recipes_ingredients: [], recipe_instructions: [], notes: [], recipe_nutrition: [], recipe_settings: [],
	ingredient_units: Object.values(units), ingredient_foods: [], tags: [], categories: [], tools: [],
	recipes_to_tags: [], recipes_to_categories: [], recipes_to_tools: [], users_to_recipes: [], recipe_timeline_events: [], recipe_comments: [],
	group_meal_plans: [], shopping_lists: [], shopping_list_items: [], multi_purpose_labels: [], household_pantry_items: []
};
const files = {};
recipes.forEach((r, n) => {
	const id = hex();
	r.id = id;
	db.recipes.push({ id, slug: r.name.toLowerCase().replace(/\W+/g, '-'), name: r.name, description: r.description, recipe_servings: r.servings, prep_time: r.prep, perform_time: r.perform, total_time: r.total, date_added: day(-30 + n), image: r.image ? 'x' : null });
	let pos = 0;
	for (const i of r.ing) {
		if (i[1] === 'raw') db.recipes_ingredients.push({ recipe_id: id, position: pos++, quantity: 1, note: i[2], title: i[0] });
		else db.recipes_ingredients.push({ recipe_id: id, position: pos++, title: i[0], quantity: i[1], unit_id: i[2] ? units[i[2]].id : null, food_id: food(i[3]).id, note: i[4] });
	}
	r.steps.forEach(([title, text], p) => db.recipe_instructions.push({ recipe_id: id, position: p, title, text }));
	(r.notes ?? []).forEach(([title, text], k) => db.notes.push({ id: k + 1, recipe_id: id, title, text }));
	r.tags.forEach((t) => db.recipes_to_tags.push({ recipe_id: id, tag_id: term(tags, t).id }));
	r.cats.forEach((c) => db.recipes_to_categories.push({ recipe_id: id, category_id: term(cats, c).id }));
	if (r.rating || r.fav) db.users_to_recipes.push({ user_id: user.id, recipe_id: id, rating: r.rating, is_favorite: r.fav });
	db.recipe_timeline_events.push({ recipe_id: id, subject: 'Recipe created', event_type: 'system', timestamp: `${day(-30 + n)}T10:00:00` });
	if (n < 3) db.recipe_timeline_events.push({ recipe_id: id, subject: 'Made it', message: n === 0 ? 'Perfect at 54°C. Try 56 for medium.' : '', event_type: 'info', timestamp: `${day(-7 + n)}T19:30:00` });
	if (r.image) files[`data/recipes/${dashed(id)}/images/original.jpg`] = readFileSync(new URL(r.image, dir));
});
db.ingredient_foods = Object.values(foods);
db.tags = Object.values(tags);
db.categories = Object.values(cats);
db.recipe_comments.push({ recipe_id: recipes[2].id, user_id: user.id, text: 'Double the ginger next time.', created_at: `${day(-3)}T12:00:00` });
const plan = [[0, 'dinner', 0], [1, 'breakfast', 1], [1, 'dinner', 2], [3, 'dinner', 3], [5, 'dessert', 4]];
for (const [d, meal, r] of plan) db.group_meal_plans.push({ date: day(d), entry_type: meal, title: '', text: '', recipe_id: recipes[r].id, recipe_scale: 1 });
db.group_meal_plans.push({ date: day(4), entry_type: 'dinner', title: 'Pizza night out', text: 'Booked for 7pm', recipe_id: null });
const label = { id: hex(), name: 'Produce' };
db.multi_purpose_labels.push(label);
const list = { id: hex(), name: 'Weekly shop' };
db.shopping_lists.push(list);
db.shopping_list_items.push(
	{ shopping_list_id: list.id, position: 0, checked: false, quantity: 6, food_id: food('lemons').id, label_id: label.id, note: '' },
	{ shopping_list_id: list.id, position: 1, checked: false, quantity: 1, note: 'Paper towels' },
	{ shopping_list_id: list.id, position: 2, checked: true, quantity: 2, food_id: food('red pepper').id, note: '' }
);
db.ingredient_foods = Object.values(foods);
for (const [f, q, u, loc, exp, min] of [['eggs', 6, null, 'Fridge', day(9), 6], ['red lentils', 500, 'gram', 'Pantry', null, null], ['butter', 1, null, 'Fridge', day(2), null], ['onion', 3, null, 'Pantry', null, 2], ['garlic', 1, null, 'Pantry', null, null], ['coconut milk', 0, null, 'Pantry', null, 1]])
	db.household_pantry_items.push({ food_id: food(f).id, quantity: q, unit_id: u ? units[u].id : null, location: loc, expires_on: exp, minimum_quantity: min });
db.ingredient_foods = Object.values(foods);

files['database.json'] = strToU8(JSON.stringify(db));
writeFileSync(out, zipSync(files));
console.log(`Wrote ${out}: ${recipes.length} recipes, ${db.group_meal_plans.length} plan entries, ${db.household_pantry_items.length} pantry items`);
