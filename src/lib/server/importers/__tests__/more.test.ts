import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { chowdown, cookn, cooknSteps, copyMeThat, isCookn, myRecipeBox, parseDsv, parseFrontMatter, recipeKeeper } from '../more';
import { openFile } from '../index';
import { unzip } from '../zip';

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const all = async (b: { recipes: AsyncIterable<any> | Iterable<any> }) => {
	const out: any[] = [];
	for await (const r of b.recipes) out.push(r);
	return out;
};

/* ───────────── Chowdown ───────────── */

const okra = `---

layout: recipe
title:  "Roasted Okra"
image: roasted-okra.jpg
tags: sides, vegetables

ingredients:
- 1 bunch of okra
- salt, pepper, etc to taste

directions:
- Wash the okra dang good
- Roast under the broiler for 10-15 mins. Keep an eye on it.

---

I love me some okra. [Salty Sow](http://saltysow.com/) does it best.`;

const pizza = `---
layout: recipe
title: Pizza
tags: [italian, dinner]
yield: 2 pizzas
components:
  - Pizza Dough
  - Mystery Sauce
directions:
  - Stretch the dough and top it
  - Bake for 8 minutes
---
`;

const dough = `---
layout: recipe
title: "Pizza Dough"
ingredients:
  - 500g flour
  - 325 ml water
directions:
  - Knead for 10 minutes
---
`;

describe('Chowdown', () => {
	const zip = () =>
		zipSync({
			'chowdown-gh-pages/_recipes/roasted-okra.md': strToU8(okra),
			'chowdown-gh-pages/_recipes/pizza.md': strToU8(pizza),
			'chowdown-gh-pages/_components/pizza-dough.md': strToU8(dough),
			'chowdown-gh-pages/images/roasted-okra.jpg': JPG
		});

	it('parses Jekyll front matter', () => {
		expect(parseFrontMatter('title: "A: b"\ntags: [x, "y"]\nlist:\n  - one\n  - two\n')).toEqual({ title: 'A: b', tags: ['x', 'y'], list: ['one', 'two'] });
	});

	it('reads recipes, tags, body as description and photos', async () => {
		const [o] = (await all(chowdown(unzip(zip())))).filter((r) => r.slug === 'roasted-okra');
		expect(o.draft.name).toBe('Roasted Okra');
		expect(o.draft.tags).toEqual(['sides', 'vegetables']);
		expect(o.draft.description).toBe('I love me some okra. Salty Sow does it best.');
		expect(o.draft.ingredients[0]).toMatchObject({ quantity: 1, unit: 'bunch', food: 'okra' });
		expect(o.draft.ingredients[1]).toMatchObject({ note: 'salt, pepper, etc to taste' });
		expect(o.draft.steps[1].timerSeconds).toBe(900);
		expect([...o.image]).toEqual([...JPG]);
	});

	it('folds components in as sections', async () => {
		const [p] = (await all(chowdown(unzip(zip())))).filter((r) => r.slug === 'pizza');
		expect(p.draft).toMatchObject({ name: 'Pizza', servings: 2, yieldText: '2 pizzas', tags: ['italian', 'dinner'] });
		expect(p.draft.ingredients[0]).toMatchObject({ section: 'Pizza Dough', quantity: 500, unit: 'g', food: 'flour' });
		expect(p.draft.ingredients[2]).toMatchObject({ food: 'Mystery Sauce', refName: 'Mystery Sauce' });
		expect(p.draft.steps.map((s: any) => [s.section ?? null, s.timerSeconds])).toEqual([[null, null], [null, 480], ['Pizza Dough', 600]]);
	});

	it('is detected by openFile', () => expect(openFile(zip(), 'site.zip').source).toBe('chowdown'));
});

/* ───────────── Copy Me That ───────────── */

const cmtHtml = `<!DOCTYPE html>
<head><meta name="copymethat_class_id_version" content="2"></head>
<html><body>
<div class = "recipe">
<div id = "name">
    Crockpot Cilantro Lime Chicken
</div>
<div id = "link">
    Adapted from <a id = "original_link" href = "https://www.example.com/cilantro-lime-chicken/">https://www.example.com/cilantro-lime-chicken/</a>
</div>
<img class= "recipeImage" src = "images/crockpot_chicken_rhs9m.jpg" width="120px"/>
<div id = "categories">
<span>Tags: </span>
    <span class = "recipeCategory">chicken</span><span> </span>
    <span class = "recipeCategory">slowcooker</span><span> </span>
</div>
<div id = "extra_info">
    <span id="made_this"> I made this. </span>
    <span id="starred">Is starred. </span>
    <span id="rating">Rated <span id = "ratingValue">4</span>/5</span>
</div>
<div id = "servings">
    Servings: <a id="recipeYield">4</a>
</div>
    <ul id = "recipeIngredients">
        <li class= "recipeIngredient">1 pound chicken breasts</li>
        <li class= "recipeIngredient_subheader">For serving:</li>
        <li class= "recipeIngredient">1/2 cup onion, diced</li>
    </ul>
    <ol id = "recipeInstructions">
        <li class = "instruction" value = "1">Dump contents into the crockpot.</li>
        <li class = "instruction" value = "2">Cook on low 4-6 hours.</li>
    </ol>
    <ul id = "recipeNotes">
        <li class = "recipeNote">To prep for the freezer: combine everything in a bag.</li>
    </ul>
</div>
<div class = "recipe">
<div id = "name">Toast</div>
    <ul id = "recipeIngredients"><li class= "recipeIngredient">1 slice bread</li></ul>
    <ol id = "recipeInstructions"><li class = "instruction">Toast it.</li></ol>
</div>
</body></html>`;

describe('Copy Me That', () => {
	const zip = () => zipSync({ 'recipes.html': strToU8(cmtHtml), 'images/crockpot_chicken_rhs9m.jpg': JPG });

	it('reads each div.recipe with tags, rating, starred, made-it and notes', async () => {
		const [c, t] = await all(copyMeThat(unzip(zip())));
		expect(c.draft).toMatchObject({ name: 'Crockpot Cilantro Lime Chicken', sourceUrl: 'https://www.example.com/cilantro-lime-chicken/', servings: 4, tags: ['chicken', 'slowcooker'] });
		expect(c.draft.ingredients).toEqual([
			expect.objectContaining({ section: null, quantity: 1, unit: 'lb', food: 'chicken breasts' }),
			expect.objectContaining({ section: 'For serving', quantity: 0.5, unit: 'cup', food: 'onion', note: 'diced' })
		]);
		expect(c.draft.steps[1]).toEqual({ section: null, text: 'Cook on low 4-6 hours.', timerSeconds: 6 * 3600 });
		expect(c.draft.notes).toEqual([{ title: '', text: 'To prep for the freezer: combine everything in a bag.' }]);
		expect(c).toMatchObject({ rating: 4, favorite: true });
		expect(c.journal[0].kind).toBe('made');
		expect(c.image[0]).toBe(0xff);
		expect(t).toMatchObject({ rating: null, favorite: false, image: null, journal: [] });
	});

	it('is detected by openFile, zipped or as a bare recipes.html', () => {
		expect(openFile(zip(), 'export.zip').source).toBe('copymethat');
		expect(openFile(strToU8(cmtHtml), 'recipes.html').source).toBe('copymethat');
	});
});

/* ───────────── Recipe Keeper ───────────── */

const rkHtml = `<!DOCTYPE html>
<html><head><style>.recipe-photo {width: 250px}</style></head>
<body>
    <div class="recipe-details">
        <meta content="2c76fe7d-09b9-426a-b44c-8ba43493e85d" itemprop="recipeId">
        <meta content="True" itemprop="recipeIsFavourite">
        <meta content="5" itemprop="recipeRating">
        <table><tr><td>
            <img src="images/2c76fe7d_0.jpg" class="recipe-photo"/>
        </td><td>
            <h2 itemprop="name">Baked Salmon Fillets Dijon</h2>
            <div>Courses: <span itemprop="recipeCourse">Main Dish</span><span>, Dinner</span>
                <meta content="Dinner" itemprop="recipeCourse"></div>
            <div>Categories: <span>Fish</span><meta content="Fish" itemprop="recipeCategory"></div>
            <div>Collections: <span>Tried and True</span><meta content="Tried and True" itemprop="recipeCollection"></div>
            <div>Source: <span itemprop="recipeSource"><a href="https://www.example.com/salmon/">https://www.example.com/salmon/</a></span></div>
            <div>Serving size: <span itemprop="recipeYield">4 servings</span></div>
            <div>Preparation time: <span>10 mins</span><meta content="PT10M" itemprop="prepTime"></div>
            <div>Cooking time: <span>15 mins</span><meta content="PT15M" itemprop="cookTime"></div>
        </td></tr>
        <tr><td>
            <div class="recipe-ingredients" itemprop="recipeIngredients">
                <p>4 (4 ounce) fillets salmon</p>
                <p>3 tablespoons Dijon mustard</p>
                <p>&#188; cup butter, melted</p>
            </div>
        </td><td>
            <div itemprop="recipeDirections">
                <p>1. Preheat oven to 400 degrees F.</p>
                <p></p>
                <p>2. Bake for 15 minutes.</p>
            </div>
        </td></tr></table>
        <div class="recipe-notes" itemprop="recipeNotes"><p>Lovely with rice.</p></div>
        <div>Calories: 330.6<meta content="330.6" itemprop="recipeNutCalories"></div>
        <div>Total Fat: 21.5g<meta content="21.5" itemprop="recipeNutTotalFat"></div>
        <div>Sodium: 552.5mg<meta content="552.5" itemprop="recipeNutSodium"></div>
        <div>Protein: 25g<meta content="25" itemprop="recipeNutProtein"></div>
        <div class="recipe-photos-div"><img src="images/2c76fe7d_0.jpg" class="recipe-photos" itemprop=photo0 /></div>
    </div>
</body></html>`;

describe('Recipe Keeper', () => {
	const zip = () => zipSync({ 'recipes.html': strToU8(rkHtml), 'images/2c76fe7d_0.jpg': JPG });

	it('reads microdata, nutrition, rating, favourite and photo', async () => {
		const [r] = await all(recipeKeeper(unzip(zip())));
		expect(r.externalId).toBe('2c76fe7d-09b9-426a-b44c-8ba43493e85d');
		expect(r.draft).toMatchObject({
			name: 'Baked Salmon Fillets Dijon',
			sourceUrl: 'https://www.example.com/salmon/',
			prepMinutes: 10,
			cookMinutes: 15,
			totalMinutes: 25,
			servings: 4,
			yieldText: '4 servings',
			tags: ['Main Dish', 'Dinner', 'Tried and True'],
			categories: ['Fish'],
			nutrition: { calories: '330.6', fat: '21.5 g', sodium: '552.5 mg', protein: '25 g' },
			notes: [{ title: '', text: 'Lovely with rice.' }]
		});
		expect(r.draft.ingredients[0]).toMatchObject({ quantity: 4, food: 'fillets salmon', note: '4 ounce' });
		expect(r.draft.ingredients[2]).toMatchObject({ quantity: 0.25, unit: 'cup', food: 'butter', note: 'melted' });
		expect(r.draft.steps).toEqual([
			{ section: null, text: 'Preheat oven to 400 degrees F.', timerSeconds: null },
			{ section: null, text: 'Bake for 15 minutes.', timerSeconds: 900 }
		]);
		expect(r).toMatchObject({ rating: 5, favorite: true });
		expect(r.image[0]).toBe(0xff);
	});

	it('is detected by openFile ahead of Copy Me That', () => expect(openFile(zip(), 'RecipeKeeper.zip').source).toBe('recipekeeper'));
});

/* ───────────── My Recipe Box ───────────── */

const mrbCsv = `title,description,preparationTime,cookingTime,inactiveTime,totalTime,quantity,ingredients,instructions,notes,nutrition,favorite,rating,categories,tags,video,source,originalPicture,
Air fryer Sliced potatoes,"Crispy and herby.",10,15,,25,4 servings,"2 large russet potatoes ((cut into slices))
2 Tablespoons Oil
1 Teaspoon Salt","Soak potatoes in water for 15 mins.

Cook at 400°F for 20-25 mins.",Do a second batch for more.,"calories : 150 kcal
carbohydrate : 25 g
saturatedFat : 1 g
servingSize : 1 serving",true,4,Sides;Vegetarian,Air fryer,https://youtube.example/v/1,https://www.example.com/potatoes/,https://www.example.com/potatoes.jpg,
Apple Salad,,15,,,,,"2 small apples","Combine.",,,false,,Sides,,https://youtube.example/v/2,,,
`;

describe('My Recipe Box', () => {
	it('reads the CSV with times, nutrition, categories, tags and video', async () => {
		const [a, b] = await all(myRecipeBox(mrbCsv));
		expect(a.draft).toMatchObject({
			name: 'Air fryer Sliced potatoes',
			description: 'Crispy and herby.',
			sourceUrl: 'https://www.example.com/potatoes/',
			prepMinutes: 10,
			cookMinutes: 15,
			totalMinutes: 25,
			servings: 4,
			yieldText: '4 servings',
			categories: ['Sides', 'Vegetarian'],
			tags: ['Air fryer'],
			nutrition: { calories: '150 kcal', carbohydrate: '25 g', saturatedFat: '1 g' }
		});
		expect(a.draft.notes).toEqual([
			{ title: '', text: 'Do a second batch for more.' },
			{ title: 'Video', text: 'https://youtube.example/v/1' },
			{ title: 'Nutrition', text: 'Serving size: 1 serving' }
		]);
		expect(a.draft.ingredients[1]).toMatchObject({ quantity: 2, unit: 'tbsp', food: 'Oil' });
		expect(a.draft.steps.map((s: any) => s.timerSeconds)).toEqual([900, 1500]);
		expect(a).toMatchObject({ rating: 4, favorite: true });
		expect(typeof a.image).toBe('function');
		// no source: the video link stands in for it
		expect(b.draft.sourceUrl).toBe('https://youtube.example/v/2');
		expect(b.image).toBeNull();
	});

	it('is told apart from a generic CSV by openFile', () => {
		expect(openFile(strToU8(mrbCsv), 'recipes.csv').source).toBe('myrecipebox');
		expect(openFile(strToU8('Title,Ingredients\nToast,1 slice bread\n'), 'x.csv').source).toBe('csv');
	});
});

/* ───────────── Cook'n ───────────── */

const dsv = (header: string[], rows: string[][]) => strToU8([header.join('||||'), ...rows.map((r) => r.join('||||'))].join('!@#%^&*()') + '!@#%^&*()');

function cooknFiles(prefix = ''): Record<string, Uint8Array> {
	const cp1252 = (s: string) => Uint8Array.from([...s].map((c) => (c === '½' ? 0xbd : c.charCodeAt(0))));
	return {
		[`${prefix}cp1252`]: strToU8('charset=WINDOWS-1252'),
		[`${prefix}temp_cookBook_desc.dsv`]: dsv(['ID', 'TITLE', 'DISPLAY_ORDER'], [['100', 'Family Recipes', '0']]),
		[`${prefix}temp_chapter_desc.dsv`]: dsv(['ID', 'TITLE', 'PARENT'], [['200', 'Desserts', '100']]),
		[`${prefix}temp_recipe_desc.dsv`]: dsv(['ID', 'TITLE', 'DESCRIPTION', 'PARENT'], [
			['300', 'Raspberry Bread Pudding', 'A family favourite', '200'],
			['301', 'Vanilla Sauce', '[null]', '200']
		]),
		[`${prefix}temp_recipe.dsv`]: cp1252(
			['ID||||INSTRUCTIONS||||SERVES||||YIELD||||COOKTIME||||COOKTIME_STRING||||PREPTIME||||PREPTIME_STRING',
				'300||||Instructions \n1. Cut bread into 1½ inch cubes. \n2. Soak for 30 minutes.\n\nTopping \n1. Bake 40 minutes at 375 degrees F.||||12||||[null]||||40||||||||15||||',
				'301||||Whisk everything.\nWarm gently for 5 minutes.||||4||||||||0||||||||0||||'].join('!@#%^&*()') + '!@#%^&*()'
		),
		[`${prefix}temp_unit.dsv`]: dsv(['ID', 'NAME', 'PLURAL_NAME', 'ABBREVIATION'], [['2', 'cup', 'cups', 'c'], ['77', 'loaf', 'loaves', '']]),
		[`${prefix}temp_food.dsv`]: dsv(['ID', 'NAME', 'PLURAL_NAME'], [['9', 'sugar', '[null]'], ['462', 'white bread', '[null]'], ['17', 'butter', '[null]']]),
		[`${prefix}temp_brand.dsv`]: dsv(['ID', 'NAME'], [['5', 'Kerrygold']]),
		[`${prefix}temp_ingredient.dsv`]: dsv(
			['ID', 'AMOUNT_QTY', 'AMOUNT_QTY_STRING', 'AMOUNT_UNIT', 'PRE_QUALIFIER', 'POST_QUALIFIER', 'INGREDIENT_FOOD_ID', 'INGREDIENT_RECIPE_ID', 'BRAND_ID', 'DISPLAY_ORDER', 'PARENT_ID'],
			[
				['1', '3.0', '3', '2', '', '', '9', '', '', '2', '300'],
				['2', '1.5', '1 1/2', '77', 'aged', ', cubed', '462', '', '', '0', '300'],
				['3', '1.0', '_', '', '', '[null]', '', '', '', '3', '300'],
				['4', '0.0', '0', '', 'Topping', '[null]', '', '', '', '4', '300'],
				['5', '1.3333333730697632', '1 1/3', '2', '', '', '17', '', '5', '5', '300'],
				['6', '1.0', '1', '2', '', '', '', '301', '', '6', '300']
			]
		),
		[`${prefix}temp_media.dsv`]: dsv(['ID', 'ENTITY_ID', 'ENTITY_TYPE', 'MEDIA_TYPE', 'MEDIA_CONTENT_TYPE'], [['197', '300', '4', 'IMAGE', 'image/png']]),
		[`${prefix}197`]: PNG
	};
}

describe("Cook'n", () => {
	it('parses the DSV tables', () => {
		expect(parseDsv('A||||B!@#%^&*()1||||[null]!@#%^&*()2||||x!@#%^&*()')).toEqual([{ A: '1', B: '' }, { A: '2', B: 'x' }]);
	});

	it('splits instructions into steps with sections', () => {
		expect(cooknSteps('Directions\n1. Mix.\n2. Rest 10 minutes,\nthen knead.\n\nGlaze\n- Drizzle.')).toEqual([
			{ section: null, text: 'Mix.', timerSeconds: null },
			{ section: null, text: 'Rest 10 minutes, then knead.', timerSeconds: 600 },
			{ section: 'Glaze', text: 'Drizzle.', timerSeconds: null }
		]);
	});

	it('joins recipes, ingredients, units, foods, chapters and photos', async () => {
		const [r, sauce] = await all(cookn(unzip(zipSync(cooknFiles()))));
		expect(r.externalId).toBe('300');
		expect(r.draft).toMatchObject({
			name: 'Raspberry Bread Pudding',
			description: 'A family favourite',
			servings: 12,
			prepMinutes: 15,
			cookMinutes: 40,
			totalMinutes: 55,
			categories: ['Desserts'],
			tags: ['Family Recipes']
		});
		expect(r.draft.ingredients).toEqual([
			{ section: null, quantity: 1.5, unit: 'loaves', food: 'white bread', note: 'aged, cubed', originalText: '1 1/2 loaf aged white bread cubed' },
			{ section: null, quantity: 3, unit: 'cups', food: 'sugar', note: null, originalText: '3 cup sugar' },
			{ section: 'Topping', quantity: 4 / 3, unit: 'cups', food: 'butter', note: null, originalText: '1 1/3 cup butter Kerrygold' },
			{ section: 'Topping', quantity: 1, unit: 'cup', food: 'Vanilla Sauce', note: null, originalText: '1 cup Vanilla Sauce', refName: 'Vanilla Sauce' }
		]);
		expect(r.draft.steps).toEqual([
			{ section: null, text: 'Cut bread into 1½ inch cubes.', timerSeconds: null },
			{ section: null, text: 'Soak for 30 minutes.', timerSeconds: 1800 },
			{ section: 'Topping', text: 'Bake 40 minutes at 375 degrees F.', timerSeconds: 2400 }
		]);
		expect(r.image[0]).toBe(0x89);
		expect(sauce.draft.steps.map((s: any) => s.text)).toEqual(['Whisk everything.', 'Warm gently for 5 minutes.']);
		expect(sauce.draft.description).toBe('');
		expect(sauce.image).toBeNull();
	});

	it('handles a zip of cookbook zips without mistaking it for Tandoor', async () => {
		const outer = zipSync({ 'book1.zip': zipSync(cooknFiles()), 'book2.zip': zipSync(cooknFiles('Book Two/')) });
		const files = unzip(outer);
		expect(isCookn(files)).toBe(true);
		const b = openFile(outer, 'cookbooks.zip');
		expect(b.source).toBe('cookn');
		expect((await all(b)).map((r) => r.draft.name)).toEqual(['Raspberry Bread Pudding', 'Vanilla Sauce', 'Raspberry Bread Pudding', 'Vanilla Sauce']);
	});

	it('still opens a real Tandoor zip of zips as Tandoor', () => {
		const inner = zipSync({ 'recipe.json': strToU8(JSON.stringify({ name: 'Dal', steps: [] })) });
		expect(openFile(zipSync({ '1.zip': inner }), 'tandoor.zip').source).toBe('tandoor');
	});
});
